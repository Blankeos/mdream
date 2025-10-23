import { createSignal, onCleanup, onMount } from "solid-js"

export default function CaptionPage() {
  const [caption, setCaption] = createSignal("")
  const [isLoading, setIsLoading] = createSignal(false)
  const [error, setError] = createSignal("")
  const [stream, setStream] = createSignal<MediaStream | null>(null)
  const [metrics, setMetrics] = createSignal<any>(null)

  let videoRef: HTMLVideoElement | undefined
  let canvasRef: HTMLCanvasElement | undefined

  onMount(async () => {
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480 },
      })
      setStream(mediaStream)
      if (videoRef) {
        videoRef.srcObject = mediaStream
      }
    } catch (err) {
      setError(`Failed to access webcam: ${(err as Error).message}`)
    }
  })

  onCleanup(() => {
    if (stream()) {
      stream()!
        .getTracks()
        .forEach((track) => track.stop())
    }
  })

  const captureFrame = (): string | null => {
    if (!videoRef || !canvasRef) return null

    const canvas = canvasRef
    const video = videoRef
    const ctx = canvas.getContext("2d")

    if (!ctx) return null

    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    ctx.drawImage(video, 0, 0)

    return canvas.toDataURL("image/jpeg", 0.8)
  }

  const generateCaption = async () => {
    const imageData = captureFrame()
    if (!imageData) {
      setError("Failed to capture image from webcam")
      return
    }

    setIsLoading(true)
    setError("")
    setCaption("")
    setMetrics(null)

    try {
      const response = await fetch("http://localhost:2020/v1/caption", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          image_url: imageData,
          length: "normal",
          stream: false,
        }),
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const data = await response.json()
      setCaption(data.caption)
      setMetrics(data.metrics)
    } catch (err) {
      setError(`Failed to generate caption: ${(err as Error).message}`)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div class="mx-auto max-w-4xl p-4">
      <h1 class="mb-6 font-bold text-2xl">Image Captioning</h1>

      <div class="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Webcam Section */}
        <div class="space-y-4">
          <h2 class="font-semibold text-lg">Webcam Feed</h2>
          <div class="overflow-hidden rounded-lg border">
            <video ref={videoRef} autoplay playsinline muted class="h-auto w-full" />
          </div>
          <canvas ref={canvasRef} class="hidden" />

          {error() && (
            <div class="rounded border border-red-400 bg-red-100 px-4 py-3 text-red-700">
              {error()}
            </div>
          )}
        </div>

        {/* Caption Section */}
        <div class="space-y-4">
          <h2 class="font-semibold text-lg">Generate Caption</h2>

          <button
            type="button"
            onClick={generateCaption}
            disabled={isLoading()}
            class="w-full rounded-md bg-green-600 px-4 py-2 text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isLoading() ? "Generating..." : "Generate Caption"}
          </button>

          {caption() && (
            <div class="rounded-md border border-blue-200 bg-blue-50 p-4">
              <h3 class="mb-2 font-semibold text-blue-800">Caption:</h3>
              <p class="text-blue-700">{caption()}</p>
            </div>
          )}

          {metrics() && (
            <div class="rounded-md border border-gray-200 bg-gray-50 p-4">
              <h3 class="mb-2 font-semibold text-gray-800">Performance Metrics:</h3>
              <div class="space-y-1 text-gray-600 text-sm">
                <p>Input tokens: {metrics().input_tokens}</p>
                <p>Output tokens: {metrics().output_tokens}</p>
                <p>Prefill time: {metrics().prefill_time_ms?.toFixed(2)}ms</p>
                <p>Decode time: {metrics().decode_time_ms?.toFixed(2)}ms</p>
                <p>TTFT: {metrics().ttft_ms?.toFixed(2)}ms</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
