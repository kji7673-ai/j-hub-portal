#!/bin/bash
echo "🚀 AI 뉴스 봇(Cloud Run Jobs) 배포 및 스케줄러 설정을 시작합니다..."

cd "$(dirname "$0")"

PROJECT_ID=$(gcloud config get-value project)
BUCKET_NAME="j-hub-portal-db-bucket-${PROJECT_ID}"
echo "📁 GCS 버킷: gs://${BUCKET_NAME}"

if [ -f .env ]; then
  export $(grep -v '^#' .env | xargs)
fi

echo "📦 Cloud Run Jobs 생성/업데이트 중..."
gcloud run jobs deploy j-hub-news-bot \
  --source . \
  --region asia-northeast3 \
  --command "python3" \
  --args "scripts/update_workspace_bot.py" \
  --set-env-vars "TZ=Asia/Seoul,GEMINI_API_KEY=${GEMINI_API_KEY},GCS_BUCKET_NAME=${BUCKET_NAME}" \
  --max-retries 1 \
  --task-timeout 600s

echo "⏰ Cloud Scheduler 작업 생성/업데이트 중 (매일 아침 6시 KST)..."
# IAM 설정 (Scheduler가 Cloud Run Job을 실행할 수 있도록)
SERVICE_ACCOUNT=$(gcloud config get-value account)
gcloud projects add-iam-policy-binding $PROJECT_ID \
    --member="user:${SERVICE_ACCOUNT}" \
    --role="roles/run.invoker" >/dev/null 2>&1

if gcloud scheduler jobs describe j-hub-news-bot-trigger --location asia-northeast3 >/dev/null 2>&1; then
    gcloud scheduler jobs update http j-hub-news-bot-trigger \
        --location asia-northeast3 \
        --schedule="0 6 * * *" \
        --time-zone="Asia/Seoul" \
        --uri="https://asia-northeast3-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/${PROJECT_ID}/jobs/j-hub-news-bot:run" \
        --http-method POST \
        --oauth-service-account-email="${SERVICE_ACCOUNT}"
else
    gcloud scheduler jobs create http j-hub-news-bot-trigger \
        --location asia-northeast3 \
        --schedule="0 6 * * *" \
        --time-zone="Asia/Seoul" \
        --uri="https://asia-northeast3-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/${PROJECT_ID}/jobs/j-hub-news-bot:run" \
        --http-method POST \
        --oauth-service-account-email="${SERVICE_ACCOUNT}"
fi

echo "✅ 모든 배포 및 스케줄러 설정이 완료되었습니다!"
echo "➡️ 지금 당장 봇을 수동으로 1회 실행해보려면 다음 명령어를 입력하세요:"
echo "gcloud run jobs execute j-hub-news-bot --region asia-northeast3"
