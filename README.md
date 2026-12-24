# LocalScribe

Personal transcription app: files, links, playlists or your microphone; speaker labels; summaries, questions and translation; export to text, Word, PDF, SRT, VTT and CSV.

## On Windows
Unzip `LocalScribe-Windows.zip`, run `install.bat`, then open LocalScribe from the desktop.
From source: install Python, ffmpeg and yt-dlp, then run `start.bat`.

Add a free key from console.groq.com in Settings. It is saved once, in `%APPDATA%\LocalScribe`.

## Online (Render)
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/reikuro404/localscribe)

Then set `APP_PASSWORD` (8+ characters) and `GROQ_API_KEY`.
Sign in with any user name and that password.

Limits of a free web host: it sleeps when idle, YouTube often blocks downloads from data centres,
and speaker labels and subtitle burning may run out of memory. The library stays in each browser.
