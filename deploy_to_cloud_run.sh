#!/bin/bash
echo "🚀 J-Hub Portal Cloud Run 배포를 시작합니다..."

cd "$(dirname "$0")"

# .env 파일에서 환경변수 로드
if [ -f .env ]; then
  export $(grep -v '^#' .env | xargs)
else
  echo "❌ .env 파일이 없습니다. 로컬 배포 환경을 먼저 구성해주세요."
  exit 1
fi

# GCP 프로젝트 ID 가져오기
PROJECT_ID=$(gcloud config get-value project)
if [ -z "$PROJECT_ID" ]; then
  echo "❌ GCP 프로젝트가 설정되어 있지 않습니다. gcloud config set project [PROJECT_ID] 를 실행하세요."
  exit 1
fi

BUCKET_NAME="j-hub-portal-db-bucket-${PROJECT_ID}"
echo "📁 데이터베이스 버킷 확인: gs://${BUCKET_NAME}"

# 버킷이 존재하는지 확인하고 없으면 생성
if ! gcloud storage ls "gs://${BUCKET_NAME}" >/dev/null 2>&1; then
  echo "⚠️ 버킷이 존재하지 않습니다. 새로 생성합니다..."
  gcloud storage buckets create "gs://${BUCKET_NAME}" --location=asia-northeast3
fi

echo "🔐 서비스 계정에 버킷 접근 권한 부여..."
SA_EMAIL=$(gcloud run services describe j-hub-portal --region asia-northeast3 --format="value(spec.template.spec.serviceAccountName)" 2>/dev/null || echo "")
if [ -n "$SA_EMAIL" ]; then
    gcloud storage buckets add-iam-policy-binding "gs://${BUCKET_NAME}" --member="serviceAccount:${SA_EMAIL}" --role="roles/storage.objectAdmin" >/dev/null 2>&1
fi

# 로컬 edu_data.db 파일을 버킷으로 백업/업로드
if ! gcloud storage ls "gs://${BUCKET_NAME}/edu_data.db" >/dev/null 2>&1; then
  if [ -f "edu_data.db" ]; then
    echo "📤 로컬 데이터베이스를 버킷에 최초로 업로드합니다..."
    gcloud storage cp edu_data.db "gs://${BUCKET_NAME}/edu_data.db"
  fi
else
  echo "☁️ 버킷에 이미 데이터베이스가 존재하여 로컬 DB로 덮어쓰지 않습니다. (비밀번호 초기화 방지)"
fi

echo "📦 Cloud Run에 FUSE 볼륨 마운트 배포 중..."
gcloud run deploy j-hub-portal \
  --source . \
  --region asia-northeast3 \
  --allow-unauthenticated \
  --timeout=3600 \
  --execution-environment gen2 \
  --add-volume=name=db-volume,type=cloud-storage,bucket=${BUCKET_NAME} \
  --add-volume-mount=volume=db-volume,mount-path=/mnt/gcs_db \
  --update-env-vars "TZ=Asia/Seoul,GEMINI_API_KEY=${GEMINI_API_KEY},SQLITE_DB_PATH=/mnt/gcs_db/edu_data.db,GCS_BUCKET_NAME=${BUCKET_NAME}"

echo "✅ 배포가 완료되었습니다!"
