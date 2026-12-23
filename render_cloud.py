#!/usr/bin/env python3
"""Cross-platform deterministic frame renderer (local Windows GPU or GitHub Actions Linux SwiftShader).

Modes:
  still --times 3 35 ... [--out-dir qa] [--ow 1920] [--glw 1280]
  bench [--frames 20] [--ow 1920] [--glw 1280]
  range --f0 0 --f1 1200 --out part.mp4 [--crf 16] [--preset veryfast] [--ow 1920] [--glw 1280]
  concat --list list.txt --out out.mp4 [--audio mix.m4a] [--crf 17] [--scale-h 1080]
"""
import argparse, base64, functools, http.server, os, shutil, socketserver, subprocess, sys, threading, time

HERE = os.path.dirname(os.path.abspath(__file__))
FILM_DIR = os.path.join(HERE, "film")
FPS = 30

def find_ffmpeg():
    if os.environ.get("FFMPEG"):
        return os.environ["FFMPEG"]
    w = shutil.which("ffmpeg")
    if w:
        return w
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return "ffmpeg"

FFMPEG = find_ffmpeg()

WIN_ARGS = [
    "--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu",
    "--enable-webgl", "--disable-gpu-vsync", "--disable-frame-rate-limit",
    "--force-color-profile=srgb", "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
    "--hide-scrollbars", "--mute-audio",
]
SWIFT_ARGS = [
    "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist", "--enable-webgl", "--enable-gpu-rasterization",
    "--disable-gpu-vsync", "--disable-frame-rate-limit",
    "--force-color-profile=srgb", "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
    "--hide-scrollbars", "--mute-audio", "--no-sandbox", "--disable-dev-shm-usage",
]

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()

class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 128

def start_server():
    handler = functools.partial(Quiet, directory=FILM_DIR)
    srv = Server(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]

def launch(pw, url):
    mode = os.environ.get("RENDER_MODE", "auto")
    use_chrome = (mode == "chrome") or (mode == "auto" and sys.platform.startswith("win") and os.environ.get("NO_CHROME") != "1")
    if mode == "chrome-swift":
        browser = pw.chromium.launch(channel="chrome", headless=True, args=SWIFT_ARGS)
    elif use_chrome:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=WIN_ARGS)
    else:
        browser = pw.chromium.launch(headless=True, args=SWIFT_ARGS)
    page = browser.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    logs = []
    page.on("console", lambda m: logs.append(f"[{m.type}] {m.text}") if m.type in ("error", "warning") else None)
    page.on("pageerror", lambda e: logs.append(f"[pageerror] {e}"))
    page.goto(url, wait_until="load", timeout=90000)
    try:
        page.wait_for_function("window.ready === true || window.readyError !== null", timeout=90000)
    except Exception:
        pass
    st = page.evaluate("({ready: window.ready, err: window.readyError, total: window.TL_TOTAL})")
    if not st.get("ready"):
        raise RuntimeError("Film init failed: %s\n%s" % (st.get("err"), "\n".join(logs[-25:])))
    if logs:
        print("page logs:", *logs[:10], sep="\n  ", flush=True)
    return browser, page, st

def dataurl_to_bytes(d):
    return base64.b64decode(d.split(",", 1)[1])

def q(url, ow, glw):
    return f"{url}?ow={ow}&glw={glw}"

def cmd_still(args):
    from playwright.sync_api import sync_playwright
    srv, port = start_server()
    os.makedirs(args.out_dir, exist_ok=True)
    with sync_playwright() as pw:
        browser, page, st = launch(pw, q(f"http://127.0.0.1:{port}/index.html", args.ow, args.glw))
        print("ready total=", st["total"], flush=True)
        for t in args.times:
            t0 = time.time()
            d = page.evaluate("(t)=>window.renderStillAt(t)", float(t))
            fn = os.path.join(args.out_dir, f"still_{t:07.2f}.png")
            with open(fn, "wb") as f:
                f.write(dataurl_to_bytes(d))
            # corner brightness check on PNG via canvas evaluate
            print(f"t={t:7.2f} -> {fn} ({time.time()-t0:.2f}s)", flush=True)
        browser.close()
    srv.shutdown()

def cmd_bench(args):
    from playwright.sync_api import sync_playwright
    srv, port = start_server()
    with sync_playwright() as pw:
        browser, page, st = launch(pw, q(f"http://127.0.0.1:{port}/index.html", args.ow, args.glw))
        page.evaluate("(t)=>window.renderAt(t)", 35.0)
        times = []
        for i in range(args.frames):
            t = 10.0 + (st["total"] - 20.0) * (i + 0.5) / args.frames
            t0 = time.time()
            page.evaluate("(t)=>window.renderAt(t)", float(t))
            times.append(time.time() - t0)
        browser.close()
    times.sort()
    mean = sum(times) / len(times)
    print(f"ow={args.ow} glw={args.glw} frames={len(times)} mean={mean*1000:.0f}ms median={times[len(times)//2]*1000:.0f}ms "
          f"est 1-worker full 1080p-equiv: {mean*st['total']*FPS/3600:.2f}h", flush=True)
    srv.shutdown()

def cmd_range(args):
    from playwright.sync_api import sync_playwright
    srv, port = start_server()
    tmp = args.out + ".part.mp4"
    os.makedirs(os.path.dirname(os.path.abspath(tmp)), exist_ok=True)
    ff = subprocess.Popen([
        FFMPEG, "-y", "-loglevel", "error", "-f", "image2pipe", "-vcodec", "mjpeg", "-r", str(FPS), "-i", "-",
        "-c:v", "libx264", "-preset", args.preset, "-crf", str(args.crf), "-threads", str(args.threads), "-pix_fmt", "yuv420p",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
        "-g", "60", "-r", str(FPS), "-movflags", "+faststart", tmp,
    ], stdin=subprocess.PIPE)
    t0 = time.time()
    try:
        with sync_playwright() as pw:
            browser, page, st = launch(pw, q(f"http://127.0.0.1:{port}/index.html", args.ow, args.glw))
            n = 0
            for fi in range(args.f0, args.f1):
                d = page.evaluate("(t)=>window.renderAt(t)", fi / FPS)
                ff.stdin.write(dataurl_to_bytes(d))
                n += 1
                if n % 100 == 0:
                    el = time.time() - t0
                    print(f"  [{args.out}] {n}/{args.f1-args.f0} frames ({n/el:.2f} fps, elapsed {el:.0f}s)", flush=True)
            browser.close()
        ff.stdin.close()
        rc = ff.wait()
        if rc != 0:
            raise RuntimeError(f"ffmpeg rc={rc}")
        os.replace(tmp, args.out)
    finally:
        try:
            if ff.poll() is None:
                ff.kill()
        except Exception:
            pass
        srv.shutdown()
    print(f"DONE {args.out} frames={args.f1-args.f0} in {time.time()-t0:.0f}s", flush=True)

def cmd_concat(args):
    with open(args.list, encoding="utf-8") as f:
        paths = [ln.strip()[6:-1] for ln in f if ln.strip().startswith("file ")]
    lst2 = args.list + ".abs.txt"
    with open(lst2, "w", encoding="utf-8") as f:
        for p in paths:
            ap = os.path.abspath(p).replace("\\", "/")
            f.write(f"file '{ap}'\n")
    # step 1: concat video-only into master at requested crf/scale
    cmd = [FFMPEG, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst2]
    vf = []
    if args.scale_h and args.scale_h != 1080:
        vf = ["-vf", f"scale=-2:{args.scale_h}:flags=lanczos"]
    cmd += ["-map", "0:v:0"]
    if vf:
        cmd += vf
    cmd += ["-c:v", "libx264", "-preset", args.preset, "-crf", str(args.crf), "-pix_fmt", "yuv420p",
            "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-r", str(FPS)]
    if args.audio and os.path.exists(args.audio):
        cmd += ["-i", args.audio, "-map", "1:a:0", "-c:a", "aac", "-b:a", args.abitrate, "-ar", "48000", "-t", f"{args.dur:.3f}"]
    cmd += ["-movflags", "+faststart", "-metadata", "title=نقطهٔ در بینهایت", "-metadata", "artist=هومینا کالکشن", args.out]
    print("concat cmd:", " ".join(cmd), flush=True)
    subprocess.check_call(cmd)
    print(f"DONE {args.out} size={os.path.getsize(args.out)/1e6:.1f}MB", flush=True)

def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="mode", required=True)
    s = sub.add_parser("still"); s.add_argument("--times", nargs="+", type=float, required=True)
    s.add_argument("--out-dir", default=os.path.join(HERE, "qa2")); s.add_argument("--ow", type=int, default=1920); s.add_argument("--glw", type=int, default=1280); s.set_defaults(fn=cmd_still)
    s = sub.add_parser("bench"); s.add_argument("--frames", type=int, default=20); s.add_argument("--ow", type=int, default=1920); s.add_argument("--glw", type=int, default=1280); s.set_defaults(fn=cmd_bench)
    s = sub.add_parser("range"); s.add_argument("--f0", type=int, required=True); s.add_argument("--f1", type=int, required=True)
    s.add_argument("--out", required=True); s.add_argument("--crf", type=int, default=16); s.add_argument("--preset", default="veryfast")
    s.add_argument("--threads", type=int, default=2); s.add_argument("--ow", type=int, default=1920); s.add_argument("--glw", type=int, default=1280); s.set_defaults(fn=cmd_range)
    s = sub.add_parser("concat"); s.add_argument("--list", required=True); s.add_argument("--out", required=True)
    s.add_argument("--audio", default=None); s.add_argument("--crf", type=int, default=17); s.add_argument("--preset", default="medium")
    s.add_argument("--scale-h", type=int, default=1080); s.add_argument("--abitrate", default="192k"); s.add_argument("--dur", type=float, default=811.5); s.set_defaults(fn=cmd_concat)
    args = ap.parse_args()
    args.fn(args)

if __name__ == "__main__":
    main()
