# Video link imports

Paste a link in Create Map or Combine Sources. The importer reads exposed WebVTT/SRT subtitles first. If there is readable media and a local worker is configured, it also extracts speech and on-screen text. A public Instagram caption is the fallback, not a transcript. An unreadable video is skipped in Combine Sources; it does not prevent you from using other ready sources.

Supported paths: canonical Instagram Reel URLs, direct HTTPS MP4/WebM or supported audio URLs, and recognized TikTok, Facebook and X video pages when their public HTML exposes a usable source. Embedded players, short/redirect links, authenticated videos and platforms that don't expose media are not guaranteed. YouTube keeps its existing transcript import.

## Enable local media processing

Public subtitle and Reel caption extraction work without this setup. To add speech and frame text, run MindScape on a Node host you control, with [FFmpeg](https://ffmpeg.org/download.html), [whisper.cpp](https://github.com/ggml-org/whisper.cpp), and [Tesseract](https://tesseract-ocr.github.io/tessdoc/) installed. Configure MindScape's server environment, then restart:

- `MINDSCAPE_WHISPER_MODEL`: absolute path to a downloaded multilingual whisper.cpp model, e.g. `ggml-base.bin`. This setting enables processing.
- `MINDSCAPE_FFMPEG`, `MINDSCAPE_WHISPER`, `MINDSCAPE_TESSERACT`: optional absolute executable paths if they aren't on PATH.
- `MINDSCAPE_OCR_LANG`: Tesseract language packs to use, default `eng` (example: `eng+hin` if installed).

Keep these tools patched and run the worker as a low-privilege service. It processes at most the first 90 seconds of media up to 24 MiB, handles one clip at a time per Node instance, and deletes temporary files. Text extraction does not interpret silent demonstrations. The current Vercel deployment does not have those binaries or models bundled. For production media analysis, provision a host with enough CPU and memory; installing tools locally does not enable them on Vercel.

Map generation uses verified free models from configured OpenRouter or Pollinations accounts; custom routers and trial-credit providers are excluded for this flow. Users do not provide a separate transcription key. Server credentials and free model availability still matter.
