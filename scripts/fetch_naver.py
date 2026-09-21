import requests
from bs4 import BeautifulSoup

def fetch_naver_news(query):
    url = f"https://search.naver.com/search.naver?where=news&query={query}"
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    }
    try:
        response = requests.get(url, headers=headers)
        soup = BeautifulSoup(response.text, 'html.parser')
        news = []
        for item in soup.select('.news_tit')[:3]:
            news.append({
                'title': item.get('title'),
                'link': item.get('href')
            })
        return news
    except Exception as e:
        print(f"Error: {e}")
        return []

print(fetch_naver_news("창신10구역 재개발"))
