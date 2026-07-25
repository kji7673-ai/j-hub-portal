import json

path = '/Users/joongilkim/Desktop/03_업무자료/법규관련/.agents/지식베이스/redteam_insights.json'
with open(path, 'r', encoding='utf-8') as f:
    try:
        data = json.load(f)
    except json.JSONDecodeError:
        data = []

data.append({
    'id': 'RT-2026-0725-004',
    'timestamp': '2026-07-25T11:09:00Z',
    'chat_id': '583085b5',
    'chat_name': 'j-hub-portal 아키텍처 레드팀 평가',
    'type': '레드팀 의견',
    'category': '아키텍처',
    'severity': 'critical',
    'title': 'j-hub-portal의 파이썬-HTML 스파게티 구조 비판',
    'problem': '파이썬 백엔드 코드(inject_approved_text.py 등) 내부에 자바스크립트와 HTML 템플릿이 하드코딩되어 프론트/백엔드 결합도가 극도로 높음.',
    'redteam_opinion': '기능이 조금만 복잡해져도 유지보수가 불가능해지는 전형적인 안티패턴(Anti-pattern). J-Hub와 J-journal이 한 레포지토리에서 얽혀있어 연쇄 장애 위험이 매우 높음.',
    'resolution': 'Jinja2 등 템플릿 엔진을 도입하여 로직과 뷰(View)를 완벽히 분리하고, 장기적으로 J-Hub(정적)와 J-journal(동적)을 분리 배치해야 함.',
    'lesson': '빠른 개발을 위한 하드코딩은 결국 기술 부채(Technical Debt)가 되어 시스템의 발목을 잡는다.',
    'is_public': True,
    'tags': ['아키텍처', 'J-hub-portal', '리팩토링'],
    'track': ['education', 'book'],
    'is_safe_for_employees': True,
    'story_arc': '실패→극복→완성',
    'episode_title': '프론트와 백엔드가 엉켜버린 괴물 저장소',
    'evidence_uri': None,
    'aftermath': 'Jinja2 템플릿 분리 및 저장소 분리 아키텍처 수립 권고'
})

with open(path, 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
