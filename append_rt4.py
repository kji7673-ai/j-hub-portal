import json

path = '/Users/joongilkim/Desktop/03_업무자료/법규관련/.agents/지식베이스/redteam_insights.json'
with open(path, 'r', encoding='utf-8') as f:
    try:
        data = json.load(f)
    except json.JSONDecodeError:
        data = []

data.append({
    'id': 'RT-2026-0725-005',
    'timestamp': '2026-07-25T11:17:00Z',
    'chat_id': '583085b5',
    'chat_name': '교육 콘텐츠 타겟 오디언스 평가',
    'type': '레드팀 의견',
    'category': '프로세스',
    'severity': 'critical',
    'title': '지식의 저주: 코딩 모르는 건축사에게 개발 무용담을 들이밀다',
    'problem': 'AI로 코딩을 해본 적 없는 현업 건축사들을 타겟으로 하면서도, 콘텐츠 내용은 개발(파이썬, JSON, CSS 등) 과정의 무용담과 기술적 어려움에 치중되어 독자들의 이해도 저하 및 이탈 유발.',
    'redteam_opinion': '진양엔지니어링의 AI 도입 목적은 건축 업무 효율화지, 전 직원의 사내 플랫폼 개발자화가 아님. 개발 과정의 성취감(메이커의 관점)이 실무자(유저의 관점)에게는 극심한 피로감과 높은 진입장벽으로 다가옴.',
    'resolution': '콘텐츠 트랙을 "실무 적용(복사해서 바로 쓰는 프롬프트)"과 "플랫폼 메이커(개발 일지)"로 철저히 분리하고, 첫 화면은 무조건 당장 실행 가능한 튜토리얼로 구성할 것.',
    'lesson': '독자(User)는 당신이 이 플랫폼을 만들기 위해 얼마나 고생했는지 관심 없다. 당장 내 퇴근을 얼마나 앞당겨줄 수 있는지가 궁금할 뿐이다.',
    'is_public': True,
    'tags': ['교육자료', 'UX', '콘텐츠기획'],
    'track': ['education', 'book'],
    'is_safe_for_employees': True,
    'story_arc': '실패→극복→완성',
    'episode_title': '지식의 저주에 빠진 매뉴얼',
    'evidence_uri': None,
    'aftermath': '교육자료의 기술/실무 트랙 완전 분리 개편 착수'
})

with open(path, 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
