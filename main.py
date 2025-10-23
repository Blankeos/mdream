import json

import cv2
import base64
import requests
import threading
import queue


def main():
    # Shared state
    frame_queue = queue.Queue(maxsize=1)
    request_pending = threading.Event()
    stop_flag = threading.Event()

    # Shared variable to hold the latest caption
    latest_caption = [""]  # Use a list to make it mutable in closure
    caption_lock = threading.Lock()

    def caption_worker():
        api_url = "http://localhost:2020/v1/caption"
        headers = {}
        while not stop_flag.is_set():
            try:
                frame = frame_queue.get(timeout=0.1)
            except queue.Empty:
                continue
            _, buffer = cv2.imencode(".jpg", frame)
            jpg_as_text = base64.b64encode(buffer).decode("utf-8")
            data_url = f"data:image/jpeg;base64,{jpg_as_text}"
            data = {"image_url": data_url, "length": "short", "stream": True}
            try:
                response = requests.post(
                    api_url, headers=headers, json=data, stream=True
                )
                if response.status_code == 200:
                    # Stream the caption token by token
                    caption_text = ""
                    for line in response.iter_lines():
                        if stop_flag.is_set():
                            break
                        if line:
                            decoded_line = line.decode("utf-8")
                            if decoded_line.startswith("data: "):
                                token = decoded_line[6:]
                                if token == "[DONE]":
                                    break
                                try:
                                    chunk_data = json.loads(token)
                                    if "chunk" in chunk_data:
                                        caption_text += chunk_data["chunk"]
                                except (json.JSONDecodeError, KeyError):
                                    # If not valid JSON or missing chunk field, treat as plain token
                                    caption_text += token
                                with caption_lock:
                                    latest_caption[0] = caption_text
                    print(f"Caption: {caption_text}")
                else:
                    print(f"Error: {response.status_code} - {response.text}")
            except Exception as e:
                print(f"Error connecting to API: {e}")
            finally:
                request_pending.clear()

    # Start caption thread
    caption_thread = threading.Thread(target=caption_worker, daemon=True)
    caption_thread.start()

    # Initialize camera
    cap = cv2.VideoCapture(0)
    if not cap.isOpened():
        print("Error: Could not open camera")
        stop_flag.set()
        caption_thread.join()
        return

    cv2.namedWindow("MoonDream Camera", cv2.WINDOW_NORMAL)
    print("Press 'c' to caption the current frame, 'q' to quit")

    while True:
        ret, frame = cap.read()
        if not ret:
            print("Error: Could not read frame")
            break

        # Draw caption on frame if available
        with caption_lock:
            caption_text = latest_caption[0]
            if caption_text:
                # Overlay caption on the frame
                font = cv2.FONT_HERSHEY_SIMPLEX
                font_scale = 0.8  # Increased font size
                color = (0, 255, 0)
                thickness = 2
                margin = 10
                line_height = 30  # Increased line height

                # Split caption into multiple lines if too long
                max_width = frame.shape[1] - 2 * margin
                words = caption_text.split()
                lines = []
                current_line = words[0] if words else ""

                for word in words[1:]:
                    test_line = current_line + " " + word
                    (text_width, _), _ = cv2.getTextSize(
                        test_line, font, font_scale, thickness
                    )
                    if text_width <= max_width:
                        current_line = test_line
                    else:
                        lines.append(current_line)
                        current_line = word
                lines.append(current_line)

                # Background rectangle for readability
                (max_line_width, text_height), baseline = cv2.getTextSize(
                    max(
                        lines,
                        key=lambda x: cv2.getTextSize(x, font, font_scale, thickness)[
                            0
                        ][0],
                    ),
                    font,
                    font_scale,
                    thickness,
                )
                total_height = len(lines) * line_height

                cv2.rectangle(
                    frame,
                    (margin, margin),
                    (margin + max_line_width, margin + total_height + baseline),
                    (0, 0, 0),
                    -1,
                )

                # Draw each line of text
                for i, line in enumerate(lines):
                    y_position = margin + (i + 1) * line_height
                    cv2.putText(
                        frame,
                        line,
                        (margin, y_position),
                        font,
                        font_scale,
                        color,
                        thickness,
                        lineType=cv2.LINE_AA,
                    )

        cv2.imshow("MoonDream Camera", frame)
        key = cv2.waitKey(1) & 0xFF
        if key == ord("q"):
            break
        elif key == ord("c") and not request_pending.is_set():
            request_pending.set()
            if not frame_queue.empty():
                try:
                    frame_queue.get_nowait()
                except queue.Empty:
                    pass
            frame_queue.put(frame.copy())

    # Cleanup
    stop_flag.set()
    caption_thread.join()
    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
