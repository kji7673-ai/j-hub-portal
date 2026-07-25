import json
from datetime import datetime

path = '/Users/joongilkim/Desktop/03_업무자료/법규관련/.agents/지식베이스/redteam_insights.json'
with open(path, 'r', encoding='utf-8') as f:
    try:
        data = json.load(f)
    except json.JSONDecodeError:
        data = []

data.append({
    'id': f'RT-{datetime.now().strftime("%Y-%m%d")}-001',
    'timestamp': datetime.now().isoformat() + 'Z',
    'chat_id': '583085b5',
    'chat_name': '교육 플랫폼 아키텍처 수준 평가',
    'type': '레드팀 의견',
    'category': '아키텍처',
    'severity': 'high',
    'title': '정적 사이트 제네레이터의 한계와 템플릿 엔진 도입의 필요성',
    'problem': '현재 교육 플랫폼(J-Hub)이 파이썬 스크립트(generate_apple_static.py) 내부에서 하드코딩된 HTML/CSS/JS 텍스트 블록(f-string)을 통해 모든 페이지를 렌더링하고 있어 유지보수성과 확장성이 극히 떨어짐.',
    'redteam_opinion': '콘텐츠(마크다운) 정리는 성공적이나, 시스템 뼈대는 스파게티 코드로 얽힌 수제작 스크립트에 불과함. UI 하나를 바꾸려 해도 2,000줄짜리 파이썬 코드를 건드려야 하는 하드코딩의 늪에 빠져 있음.',
    'resolution': '파이썬 로직에서 HTML을 완벽히 분리하고, Jinja2와 같은 전문 템플릿 엔진을 도입하여 모듈화(Componentization)된 아키텍처로 리팩토링해야 함.',
    'lesson': '겉모습(UI)의 세련됨이 시스템의 내실을 담보하지 않는다. 진정한 엔터프라이즈 시스템은 디자인이 아니라 견고한 뼈대(아키텍처)에서 나온다.',
    'is_public': True,
    'tags': ['아키텍처', '리팩토링', 'Jinja2'],
    'track': ['education', 'book'],
    'is_safe_for_employees': False,
    'story_arc': '실패→극복→완성',
    'episode_title': '하드코딩 2000줄의 늪',
    'evidence_uri': None,
    'aftermath': 'Jinja2 기반 템플릿 엔진 도입을 위한 Phase 1 아키텍처 리팩토링 제안'
})

with open(path, 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
