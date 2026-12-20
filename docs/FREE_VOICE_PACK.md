# Free Voice Pack

Map Summary starts preparing the English voice pack when it opens. If the browser advertises Data Saver, the user starts the download from Voice instead. Browser Voice stays available; this dialog does not call the credit-based audio route.

- The Kokoro 82M v1.0 8-bit model is about 92 MB, excluding the smaller runtime and voice assets. The browser downloads and caches public files on the device. The model is not committed, stored in Supabase, or uploaded to Vercel.
- The worker generates speech from the summary on the device and encodes one MP3. Listen and Save MP3 reuse the last rendered file for the same summary and voice. Playback speed does not change the exported MP3.
- Summary text and rendered MP3 chunks are cached locally in the browser (IndexedDB, capped at ~50 MB or the last 20 audio sets) so repeat opens and playback start immediately across reloads. Once Free Voice Pack has been enabled on a device (and Data Saver is off), newly generated summaries silently cache their continuous MP3 in the background using the last-selected voice. Use **Voice → Clear audio cache** to remove saved audio chunks.
- If a download or generation fails, users can retry, use Browser Voice, or save TXT. Clearing browser site data can remove the pack.
- The ONNX runtime asset URL in next.config.ts matches the Transformers.js version in package-lock.json. Recheck the browser download, caching, and playback when updating either dependency.

Upstream notices: [Kokoro model](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX), [Kokoro.js](https://github.com/hexgrad/kokoro/tree/main/kokoro.js), [Transformers.js](https://github.com/huggingface/transformers.js), [phonemizer](https://github.com/xenova/phonemizer.js), [LAME.js encoder and source](https://github.com/shijinyu/lamejs). Include applicable upstream license notices when distributing a build.

