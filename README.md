# openai-image-mcp

A tiny, zero-dependency [MCP](https://modelcontextprotocol.io) stdio server that generates images with the OpenAI image API (**gpt-image-2** by default). Built to run inside Claude Code on the web (cloud sessions).

- **One tool:** `generate_image(prompt, size?, quality?, output_path?, n?)`
- Saves a PNG into the workspace (`./generated-images/` by default) **and** returns the image inline.
- **No API key is stored in this repo.** The key is read from the `OPENAI_API_KEY` environment variable at runtime.
- Requires **Node 18+** (uses global `fetch`). No `npm install` needed.

## Use in Claude Code on the web

In your cloud environment (claude.ai/code → environment → gear):

1. **Environment variables** — add your key (this field is private to you):
   ```
   OPENAI_API_KEY=sk-...
   ```
2. **Setup script** — clone this repo and register the server before Claude Code launches:
   ```bash
   git clone --depth 1 https://github.com/LaneConsultancy/openai-image-mcp "$HOME/.openai-image-mcp"
   if [ -n "$OPENAI_API_KEY" ]; then
     claude mcp add --scope local --transport stdio \
       --env OPENAI_API_KEY="$OPENAI_API_KEY" \
       openai-image -- node "$HOME/.openai-image-mcp/server.js"
   fi
   ```

Then in a session: *"generate an image of … and save it to ./public/hero.png"*.

## Local use

```bash
OPENAI_API_KEY=sk-... claude mcp add --transport stdio \
  --env OPENAI_API_KEY="$OPENAI_API_KEY" \
  openai-image -- node /path/to/openai-image-mcp/server.js
```

## Parameters

| Param | Type | Notes |
|---|---|---|
| `prompt` | string (required) | What to generate |
| `size` | `1024x1024` \| `1536x1024` \| `1024x1536` \| `auto` | Default `1024x1024` |
| `quality` | `low` \| `medium` \| `high` \| `auto` | Default `high` |
| `output_path` | string | Where to save (e.g. `./public/hero.png`) |
| `n` | integer 1–4 | Number of images |

Set `OPENAI_IMAGE_MODEL` to override the model (default `gpt-image-2`).
