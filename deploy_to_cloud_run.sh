#!/bin/bash
echo "🚀 J-Hub Portal Cloud Run 배포를 시작합니다..."

# .env 파일에서 환경변수 로드
if [ -f .env ]; then
  export $(grep -v '^#' .env | xargs)
else
  echo "❌ .env 파일이 없습니다. 로컬 배포 환경을 먼저 구성해주세요."
  exit 1
fi

# Cloud Run 배포 실행 (환경변수는 Cloud Run 콘솔 또는 Secret Manager에 설정된 값 유지)
gcloud run deploy j-hub-portal \
  --source . \
  --region asia-northeast3 \
  --allow-unauthenticated \
  --timeout=3600 \
  --update-env-vars "GEMINI_API_KEY=${GEMINI_API_KEY}"

echo "✅ 배포가 완료되었습니다!"
