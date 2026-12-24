# LocalScribe

Turn recordings into text on your own computer, using Groq's free tier for the transcription.

![A transcript with speaker names and timestamps (sample text)](docs/screenshot.png)

## What it does

- Transcribes audio and video files, links (including playlists) and microphone recordings, several at a time
- Labels speakers, and lets you edit, search, and find and replace
- Summarizes, translates and answers questions about a recording
- Exports to text, Word, PDF, SRT, VTT and CSV, and adds subtitles to videos
- Keeps your library in your browser, with backup and restore

## Get it for Windows

1. [Download LocalScribe for Windows](https://github.com/reikuro404/localscribe/releases/latest/download/LocalScribe-Windows.zip) and extract it.
2. Run `install.bat`, then open LocalScribe from your desktop.
3. Create a free key at [console.groq.com](https://console.groq.com) and paste it in **Settings**. You only do this once.

To run from source instead, install Python, ffmpeg and yt-dlp (plus `pip install numpy sherpa-onnx` for speaker labels) and run `start.bat`.

## Put it online

[Set it up on Render](https://render.com/deploy?repo=https://github.com/reikuro404/localscribe), then enter a password of 8 characters or more (`APP_PASSWORD`) and your Groq key (`GROQ_API_KEY`). Sign in with any user name and that password.

A free web host sleeps when unused and may run out of memory on speaker labels or video subtitles. YouTube often blocks downloads from hosting companies.

## Privacy

Audio is sent to Groq for transcription, and transcript text is sent there for summaries, translations and questions. Speaker detection runs on the computer running the app.
