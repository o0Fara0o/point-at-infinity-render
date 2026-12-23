# Point at Infinity — Cloud Renderer

Self-contained WebGL2 + Canvas2D film renderer for «نقطهٔ در بینهایت» rendered in parallel on GitHub Actions (no local GPU/bandwidth needed).

## Trigger via REST (token with `repo` + `workflow` scopes)

Preview (640×360, fast):
```
POST https://api.github.com/repos/o0Fara0o/point-at-infinity-render/actions/workflows/render.yml/dispatches
{"ref":"main","inputs":{"mode":"preview","shards":48,"tag_suffix":"v2"}}
```

High-quality master (1920×1080):
```
{"ref":"main","inputs":{"mode":"master","shards":48,"tag_suffix":"v2"}}
```

Outputs are published as permanent assets on GitHub Releases:
- `preview-<tag_suffix>` → `preview_360p.mp4`, `subtitles_fa.srt`
- `master-<tag_suffix>` → `master_1080p.mp4`, `subtitles_fa.srt`

Audio mix (`audio/mix_gemini.m4a`): Gemini TTS Charon narration (113 lines) + original procedural score, −16 LUFS. Video timing is deterministic (`renderAt(t)`), so all parallel shards join seamlessly.
