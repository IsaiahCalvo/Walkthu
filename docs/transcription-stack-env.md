# Transcription Stack Env

Local mode:

```env
WALKTHROUGH_FFMPEG_BIN=ffmpeg
WALKTHROUGH_FFPROBE_BIN=ffprobe
WALKTHROUGH_WHISPER_BIN=whisper-cli
WALKTHROUGH_WHISPER_MODEL=/path/to/ggml-large-v3-turbo.bin
WALKTHROUGH_WHISPER_DEVICE=mps
WALKTHROUGH_LOCAL_LLM_URL=http://localhost:11434/api/generate
WALKTHROUGH_LOCAL_LLM_MODEL=qwen3:8b
WALKTHROUGH_LOCAL_LLM_TIMEOUT_MS=60000
```

Cloud mode:

```env
WALKTHROUGH_CLOUD_AI_ENABLED=false
WALKTHROUGH_DISABLE_CLOUD_AI=true
DEEPGRAM_API_KEY=
WALKTHROUGH_DEEPGRAM_MODEL=nova-3
WALKTHROUGH_DEEPGRAM_TIMEOUT_MS=120000
WALKTHROUGH_FFPROBE_BIN=ffprobe
ASSEMBLYAI_API_KEY=
WALKTHROUGH_ASSEMBLYAI_MODEL=universal-2
WALKTHROUGH_ASSEMBLYAI_REQUEST_TIMEOUT_MS=120000
WALKTHROUGH_ASSEMBLYAI_TIMEOUT_MS=600000
GEMINI_API_KEY=
WALKTHROUGH_GEMINI_MODEL=gemini-2.5-flash
WALKTHROUGH_GEMINI_MAX_OUTPUT_TOKENS=4096
WALKTHROUGH_GPT_SCHEMA_FALLBACK_MODEL=gpt-6-luna
WALKTHROUGH_OPENAI_SCHEMA_FALLBACK_ENABLED=false
```

Optional:

```env
WALKTHROUGH_AI_MAX_ACTIVE_JOBS_PER_USER=2
WALKTHROUGH_AI_MAX_JOBS_PER_HOUR_PER_USER=8
WALKTHROUGH_AI_MAX_CLOUD_TRANSCRIPTION_SECONDS_PER_DAY=10800
WALKTHROUGH_AI_MAX_MEETING_NOTES_CHARS=200000
WALKTHROUGH_AI_MAX_MEETING_NOTES_CHARS_PER_DAY=300000
WALKTHROUGH_AI_MAX_TTS_CHARS=5000
WALKTHROUGH_AI_MAX_TTS_CHARS_PER_DAY=50000
WALKTHROUGH_AI_MAX_AUDIO_DURATION_OVERAGE_MS=30000
WALKTHROUGH_DEEPGRAM_DIARIZE=true
WALKTHROUGH_ASSEMBLYAI_COMPARE=false
WALKTHROUGH_ASSEMBLYAI_POLL_MS=3000
WALKTHROUGH_GEMINI_QUALITY=pro
WALKTHROUGH_WHISPER_ARGS=-m {model} -f {audio} -otxt -of {output} -nt --device mps
OPENAI_API_KEY=
# Real line times and speakers from a second pass on gpt-4o-transcribe-diarize
# (about $0.017 a minute more, and slower). Off when unset.
WALKTHROUGH_OPENAI_TIMING_MODEL=
```

Deepgram Nova-3 is the primary cloud speech-to-text provider. AssemblyAI
Universal-2 is the cloud fallback provider. AssemblyAI QA comparison can double
speech-to-text spend and should stay off in production unless a QA budget is
explicitly approved. OpenAI is kept for meeting-intelligence schema fallback,
not as a speech-to-text fallback, and it only runs when
`WALKTHROUGH_OPENAI_SCHEMA_FALLBACK_ENABLED=true`.

Before adding production keys, keep `WALKTHROUGH_CLOUD_AI_ENABLED=false` and
`WALKTHROUGH_DISABLE_CLOUD_AI=true`. After staging passes, flip to
`WALKTHROUGH_CLOUD_AI_ENABLED=true` and remove/disable
`WALKTHROUGH_DISABLE_CLOUD_AI`. Also set provider dashboard spend limits for
Deepgram, AssemblyAI, Gemini, and OpenAI; application rate limits are a safety
guard, not the final budget control.
