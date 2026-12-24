<p align="center">
  <img src="assets/logo.svg" width="104" alt="Batch Studio logo">
</p>

<h1 align="center">Batch Studio for ComfyUI</h1>

<p align="center">Turn a CSV of prompts into a batch of images, using your own ComfyUI and your own workflow.</p>

![Batch Studio after finishing a four job batch](docs/screenshot.jpg)

<p align="center"><sub>Shown with a test server, so the result pictures are placeholders.</sub></p>

One HTML file. No install, no build step, no account.

## What it does

- Reads any ComfyUI workflow exported in API format and finds the prompt, size, sampler, seed and model inputs, including graphs built from separate sampler nodes (`SamplerCustomAdvanced`)
- Lists the model files **your** ComfyUI has, so a workflow made on another computer can be pointed at your models
- Runs a CSV of prompts one job at a time, with pause, stop, retry and per job results
- Keeps progress in the browser, so a reload does not repeat finished jobs
- Takes one reference image for all jobs or a different one per job, and skips a face or style adapter for jobs without a picture
- Names downloaded files from any column of your CSV
- Lets you correct the node choice by hand if a workflow is unusual

## Quick start

1. Start ComfyUI with `--enable-cors-header` added to its launch command.
2. Download this repository and open `index.html` in Chrome or Edge.
3. Enter your ComfyUI address and click **Test connection**.
4. Upload your workflow. In ComfyUI choose **Workflow, then Export (API)**. Older versions need **Dev mode** turned on in Settings first.
5. Upload your CSV.
6. Click **Start batch**.

To try it without preparing anything, use [`examples/workflow_api.json`](examples/workflow_api.json) with [`examples/prompts.csv`](examples/prompts.csv), then pick one of your checkpoints under **Models**.

## CSV format

Only a `prompt` column is required. Any other column can be used in the download file name.

```csv
name,prompt
lighthouse,"A lighthouse on a rocky coast at sunset"
pine_forest,"A misty pine forest in the early morning"
```

The file name box accepts `{n}` for the row number and `{column}` for any column, for example `{name}` or `chap{chapter}_scene{shot}`.

## Settings

| Setting | What it changes |
|---|---|
| Server address | Where your ComfyUI runs: this computer, your network or a hosted machine |
| Node mapping | Which node receives the prompt, the negative prompt and the reference image |
| Models | Which of your model files the workflow loads |
| Size | Width, height and images per prompt, with shapes based on the workflow's own size |
| Quality | Steps, CFG, guidance, sampler, scheduler and denoise |
| Seed | A new seed for every job, or one fixed seed |

A setting appears only when your workflow has it. Values you do not change are sent exactly as the workflow saved them.

## Privacy and safety

- The page talks only to the server address you enter. It loads no outside scripts or fonts and sends no analytics.
- Jobs, images and settings are stored in your browser. **Clear all data** removes them.
- `--enable-cors-header` lets other web pages in your browser reach your ComfyUI too. Use it only while you need it, and do not expose ComfyUI to the internet without protection.

## Tests

The workflow reading and job building logic lives in its own block inside `index.html` and is tested with Node 20 or newer:

```bash
node --test
```

## Limits

- Jobs run one at a time. **Stop** finishes the current job first.
- Saving straight into a chosen folder needs Chrome or Edge. Other browsers use normal downloads.
- The app drives the nodes your workflow already has. It does not add stages such as upscaling.

## License

[MIT](LICENSE)
