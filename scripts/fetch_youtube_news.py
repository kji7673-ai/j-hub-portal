#!/usr/bin/env python3
import os
import sys
import json
import urllib.request
import urllib.parse
from datetime import datetime

def load_env():
    env_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), '.env')
    if os.path.exists(env_path):
        with open(env_path, 'r') as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith('#') and '=' in line:
                    key, val = line.split('=', 1)
                    os.environ[key.strip()] = val.strip()

def fetch_youtube_news():
    load_env()
    api_key = os.environ.get('YOUTUBE_API_KEY') or os.environ.get('GEMINI_API_KEY')
    if not api_key:
        print("⚠️ No YouTube API Key found. Skipping YouTube fetch.")
        return

    queries = ["창신 10구역 재개발", "종로구청 재개발", "창신동 정비사업"]
    all_videos = []
    seen_ids = set()

    print("🚀 유튜브 동향 수집 시작...")

    for query in queries:
        encoded_query = urllib.parse.quote(query)
        url = f"https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&q={encoded_query}&order=date&maxResults=5&key={api_key}"

        try:
            req = urllib.request.Request(url)
            with urllib.request.urlopen(req, timeout=10) as response:
                data = json.loads(response.read().decode())

                for item in data.get('items', []):
                    video_id = item['id']['videoId']
                    if video_id in seen_ids:
                        continue
                    seen_ids.add(video_id)

                    snippet = item['snippet']
                    title = snippet.get('title', '')
                    desc = snippet.get('description', '')
                    channel = snippet.get('channelTitle', '')
                    published_at = snippet.get('publishedAt', '')

                    # Format date
                    try:
                        dt = datetime.strptime(published_at, "%Y-%m-%dT%H:%M:%SZ")
                        date_str = dt.strftime("%Y.%m.%d")
                    except:
                        date_str = published_at

                    thumb_url = snippet.get('thumbnails', {}).get('medium', {}).get('url', '')

                    all_videos.append({
                        "category": "유튜브 영상/공고",
                        "title": title,
                        "excerpt": (desc[:150] + '...') if desc else f"{channel} 채널의 영상입니다.",
                        "meta": f"YouTube ({channel}) | {date_str}",
                        "url": f"https://www.youtube.com/watch?v={video_id}",
                        "thumbnail": thumb_url
                    })
            print(f"   ✅ [유튜브 검색] '{query}': {len(all_videos)}건 누적")
        except Exception as e:
            print(f"   ⚠️ [유튜브 검색] '{query}' 실패: {e}")

    # Sort by date (assuming metadata has date string at the end, though we ordered by date in API)
    # Actually, we can just keep them as they are.

    data_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'data')
    os.makedirs(data_dir, exist_ok=True)
    out_path = os.path.join(data_dir, 'youtube_articles.json')

    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(all_videos, f, ensure_ascii=False, indent=4)

    print(f"\n✅ 유튜브 수집 총 {len(all_videos)}건 저장 완료: {out_path}")

if __name__ == "__main__":
    fetch_youtube_news()
