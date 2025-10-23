import { AutoProcessor, AutoTokenizer, Moondream1ForConditionalGeneration, PreTrainedModel, PreTrainedTokenizer, Processor, RawImage } from "@huggingface/transformers"
import { createSignal, onCleanup, onMount } from "solid-js"

export default function VQAPage() {
  const [question, setQuestion] = createSignal("")
  const [answer, setAnswer] = createSignal("")
  const [isLoading, setIsLoading] = createSignal(false)
  const [isModelLoading, setIsModelLoading] = createSignal(false)
  const [error, setError] = createSignal("")
  const [stream, setStream] = createSignal<MediaStream | null>(null)
  const [model, setModel] = createSignal<any>(null)
  const [processor, setProcessor] = createSignal<any>(null)
  const [tokenizer, setTokenizer] = createSignal<any>(null)

  let videoRef: HTMLVideoElement | undefined
  let canvasRef: HTMLCanvasElement | undefined

  let mmodel: PreTrainedModel | undefined;
  let pprocessor: Processor | undefined;
  let ttokenizer: PreTrainedTokenizer | undefined;
  const loadModel = async () => {
    if (model()) return
    setIsModelLoading(true)
    try {
      // Load processor, tokenizer and model
      const model_id = 'Xenova/moondream2';
      const processor = await AutoProcessor.from_pretrained(model_id);
      const tokenizer = await AutoTokenizer.from_pretrained(model_id);
      const model = await Moondream1ForConditionalGeneration.from_pretrained(model_id, {
          dtype: {
              embed_tokens: 'fp16', // or 'fp32'
              vision_encoder: 'fp16', // or 'q8'
              decoder_model_merged: 'q4', // or 'q4f16' or 'q8'
          },
          device: 'webgpu',
      });

      mmodel = model
      pprocessor = processor
      ttokenizer = tokenizer
    } catch (err) {
      setError(`Failed to load model: ${(err as Error).message}`)
    } finally {
      setIsModelLoading(false)
    }
  }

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
      for (const track of stream()!.getTracks()) {
        track.stop()
      }
    }
  })

  const captureFrame = (): Promise<HTMLImageElement | null> => {
    return new Promise((resolve) => {
      if (!videoRef || !canvasRef) {
        resolve(null)
        return
      }

      const canvas = canvasRef
      const video = videoRef
      const ctx = canvas.getContext("2d")

      if (!ctx) {
        resolve(null)
        return
      }

      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      ctx.drawImage(video, 0, 0)

      const dataURL = canvas.toDataURL("image/jpeg", 0.8)
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => resolve(null)
      img.src = dataURL
    })
  }

  const askQuestion = async () => {
    if (!question().trim()) {
      setError("Please enter a question")
      return
    }

    await loadModel()

    if (!mmodel || !pprocessor || !ttokenizer) {
      setError("Model not loaded")
      return
    }

    const image = await captureFrame()
    if (!image) {
      setError("Failed to capture image from webcam")
      return
    }

    setIsLoading(true)
    setError("")
    setAnswer("")

    try {
      // Prepare text inputs
      const prompt = question();
      const text = `<image>\n\nQuestion: ${prompt}\n\nAnswer:`;
      const text_inputs = ttokenizer(text)

      // Prepare vision inputs
      const url = image.src;
      const rawImage = await RawImage.fromURL(url);
      const vision_inputs = await pprocessor(rawImage)

      // Generate response
      const output = await mmodel.generate({
        input_ids: text_inputs.input_ids,
        pixel_values: vision_inputs.pixel_values,
        do_sample: false,
        max_new_tokens: 64,
      })
      const decoded = ttokenizer.batch_decode(output as any, { skip_special_tokens: false });

      // Extract the part after "Answer: "
      let fullResponse = decoded[0];
      const answerPrefix = 'Answer: ';
      const index = fullResponse.indexOf(answerPrefix);
      let generatedAnswer = fullResponse;
      if (index !== -1) {
        generatedAnswer = fullResponse.substring(index + answerPrefix.length);
      }
      // Remove trailing <|endoftext|> if present
      generatedAnswer = generatedAnswer.replace(/<\|endoftext\|>$/, '');
      setAnswer(generatedAnswer)
    } catch (err) {
      setError(`Failed to get answer: ${(err as Error).message}`)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div class="mx-auto max-w-4xl p-4">
      <h1 class="mb-6 font-bold text-2xl">Visual Question Answering</h1>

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

        {/* Question & Answer Section */}
        <div class="space-y-4">
          <h2 class="font-semibold text-lg">Ask a Question</h2>

          <div class="space-y-2">
            <label for="question" class="block font-medium text-sm">
              Question about the image:
            </label>
            <input
              id="question"
              type="text"
              value={question()}
              onInput={(e) => setQuestion(e.currentTarget.value)}
              placeholder="What do you see in this image?"
              class="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              disabled={isLoading() || isModelLoading()}
            />
          </div>

          <button
            type="button"
            onClick={askQuestion}
            disabled={isLoading() || isModelLoading() || !question().trim()}
            class="w-full rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isModelLoading() ? "Loading model..." : isLoading() ? "Analyzing..." : "Ask Question"}
          </button>

          {answer() && (
            <div class="rounded-md border border-green-200 bg-green-50 p-4">
              <h3 class="mb-2 font-semibold text-green-800">Answer:</h3>
              <p class="text-green-700">{answer()}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
