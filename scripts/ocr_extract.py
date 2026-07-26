#!/usr/bin/env python3
"""
ocr_extract.py
macOS 내장 Vision 프레임워크를 사용하여 이미지에서 텍스트를 추출하는 스크립트.

사용법:
  python3 ocr_extract.py <이미지_경로>
"""

import sys
import os
import subprocess
import json

SWIFT_SCRIPT = """
import Foundation
import Vision

let args = CommandLine.arguments
if args.count < 2 {
    print("Error: No image path provided")
    exit(1)
}

let imagePath = args[1]
guard let imageURL = URL(string: "file://" + imagePath) else {
    print("Error: Invalid URL")
    exit(1)
}

let requestHandler = VNImageRequestHandler(url: imageURL, options: [:])
let request = VNRecognizeTextRequest { (request, error) in
    if let error = error {
        print("Error: \\(error.localizedDescription)")
        return
    }
    
    guard let observations = request.results as? [VNRecognizedTextObservation] else {
        return
    }
    
    var extractedText = ""
    for observation in observations {
        guard let topCandidate = observation.topCandidates(1).first else { continue }
        extractedText += topCandidate.string + "\\n"
    }
    
    print(extractedText)
}

// 한국어와 영어 인식
request.recognitionLanguages = ["ko-KR", "en-US"]
request.recognitionLevel = .accurate
request.usesLanguageCorrection = true

do {
    try requestHandler.perform([request])
} catch {
    print("Error: \\(error.localizedDescription)")
}
}
"""

import base64
import requests

def extract_text_gemini(image_path: str) -> str:
    """Gemini API (1.5 Flash)를 사용하여 텍스트 추출"""
    api_key = os.environ.get('GEMINI_API_KEY')
    if not api_key:
        print("Error: GEMINI_API_KEY 환경변수가 설정되지 않았습니다.", file=sys.stderr)
        sys.exit(1)
        
    try:
        with open(image_path, "rb") as image_file:
            base64_image = base64.b64encode(image_file.read()).decode('utf-8')
    except Exception as e:
        print(f"이미지 읽기 실패: {e}", file=sys.stderr)
        sys.exit(1)
        
    ext = image_path.rsplit('.', 1)[-1].lower()
    mime_type = "image/png"
    if ext in ['jpg', 'jpeg']:
        mime_type = "image/jpeg"
        
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key={api_key}"
    headers = {"Content-Type": "application/json"}
    payload = {
        "contents": [
            {
                "parts": [
                    {"text": "이 이미지에 있는 모든 텍스트를 그대로 추출해줘. 마크다운 없이 순수 텍스트만 출력해."},
                    {
                        "inline_data": {
                            "mime_type": mime_type,
                            "data": base64_image
                        }
                    }
                ]
            }
        ]
    }
    
    import time
    for attempt in range(3):
        try:
            response = requests.post(url, headers=headers, json=payload, timeout=90)
            response.raise_for_status()
            result = response.json()
            return result['candidates'][0]['content']['parts'][0]['text'].strip()
        except requests.exceptions.Timeout:
            print(f"Gemini API Timeout (attempt {attempt+1}/3). Retrying...", file=sys.stderr)
            time.sleep(2)
        except Exception as e:
            print(f"Gemini API 실패: {e}", file=sys.stderr)
            if hasattr(e, 'response') and e.response is not None:
                print(f"Response: {e.response.text}", file=sys.stderr)
            sys.exit(1)
            
    print("Gemini API Timeout exceeded all retries.", file=sys.stderr)
    sys.exit(1)

def extract_text_vision(image_path: str) -> str:
    """macOS Vision 프레임워크를 사용하여 텍스트 추출"""
    # 임시 Swift 스크립트 파일 생성
    script_path = "/tmp/vision_ocr.swift"
    with open(script_path, "w", encoding="utf-8") as f:
        f.write(SWIFT_SCRIPT)
    
    try:
        # Swift 스크립트 실행
        result = subprocess.run(
            ["swift", script_path, os.path.abspath(image_path)],
            capture_output=True,
            text=True,
            check=True
        )
        return result.stdout.strip()
    except subprocess.CalledProcessError as e:
        print(f"OCR 실패: {e.stderr}", file=sys.stderr)
        return ""
    finally:
        # 임시 파일 삭제
        if os.path.exists(script_path):
            os.remove(script_path)

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("사용법: python3 ocr_extract.py <이미지_경로>")
        sys.exit(1)
    
    image_path = sys.argv[1]
    if not os.path.exists(image_path):
        print(f"파일을 찾을 수 없습니다: {image_path}")
        sys.exit(1)
    
    # PDF는 향후 변환 로직 추가 필요, 현재는 이미지 위주
    if image_path.lower().endswith('.pdf'):
        try:
            import pypdf
            reader = pypdf.PdfReader(image_path)
            text_chunks = []
            for page in reader.pages:
                chunk = page.extract_text()
                if chunk:
                    text_chunks.append(chunk)
            print("\n".join(text_chunks))
            sys.exit(0)
        except Exception as e:
            print(f"[PDF Extract Error] {e}", file=sys.stderr)
            sys.exit(1)
        
    import shutil
    if shutil.which("swift"):
        text = extract_text_vision(image_path)
    else:
        text = extract_text_gemini(image_path)
        
    print(text)
