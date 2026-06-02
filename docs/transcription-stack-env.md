# Transcription Stack Env

Local mode:

```env
WALKTHROUGH_FFMPEG_BIN=ffmpeg
WALKTHROUGH_WHISPER_BIN=whisper-cli
WALKTHROUGH_WHISPER_MODEL=/path/to/ggml-large-v3-turbo.bin
WALKTHROUGH_WHISPER_DEVICE=mps
WALKTHROUGH_LOCAL_LLM_URL=http://localhost:11434/api/generate
WALKTHROUGH_LOCAL_LLM_MODEL=qwen3:8b
```

Cloud mode:

```env
DEEPGRAM_API_KEY=
WALKTHROUGH_DEEPGRAM_MODEL=nova-3
ASSEMBLYAI_API_KEY=
WALKTHROUGH_ASSEMBLYAI_MODEL=universal-2
GEMINI_API_KEY=
WALKTHROUGH_GEMINI_MODEL=gemini-2.5-flash
WALKTHROUGH_GPT_SCHEMA_FALLBACK_MODEL=gpt-4.1-mini
```

Optional:

```env
WALKTHROUGH_DEEPGRAM_DIARIZE=true
WALKTHROUGH_ASSEMBLYAI_COMPARE=true
WALKTHROUGH_ASSEMBLYAI_POLL_MS=3000
WALKTHROUGH_ASSEMBLYAI_TIMEOUT_MS=600000
WALKTHROUGH_GEMINI_QUALITY=pro
WALKTHROUGH_WHISPER_ARGS=-m {model} -f {audio} -otxt -of {output} -nt --device mps
OPENAI_API_KEY=
```

Deepgram Nova-3 is the primary cloud speech-to-text provider. AssemblyAI
Universal-2 is the cloud fallback and QA comparison provider. OpenAI is kept for
meeting-intelligence schema fallback, not as a speech-to-text fallback.
