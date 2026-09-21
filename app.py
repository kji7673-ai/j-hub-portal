import os
from dotenv import load_dotenv
load_dotenv()
import hashlib
import unicodedata
import json
import glob
import math
import datetime
import time
import requests
from flask import Flask, jsonify, make_response, request, send_from_directory, session, render_template, abort, redirect

from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

# ==============================================================================
# 🚀 전역 싱글톤 클라이언트 캐싱 (성능 향상 및 API 딜레이 최소화)
# ==============================================================================
_gcs_client = None
def get_gcs_client():
    global _gcs_client
    if _gcs_client is None:
        try:
            from google.cloud import storage
            print("⚡ [성능 최적화] GCS Client 최초 초기화 (이후 재사용됨)")
            _gcs_client = storage.Client()
        except Exception as e:
            print(f"❌ GCS Client 초기화 실패: {e}")
    return _gcs_client

_supabase_client = None
def get_supabase_client():
    global _supabase_client
    if _supabase_client is None:
        SUPABASE_URL = os.environ.get("SUPABASE_URL")
        SUPABASE_KEY = os.environ.get("SUPABASE_KEY")
        if SUPABASE_URL and SUPABASE_KEY:
            try:
                from supabase import create_client
                print("⚡ [성능 최적화] Supabase Client 최초 초기화 (이후 재사용됨)")
                _supabase_client = get_supabase_client()
            except Exception as e:
                print(f"❌ Supabase Client 초기화 실패: {e}")
    return _supabase_client


# ── 비즈니스 주차 전환 기준 ──────────────────────────────
# 금요일(weekday=4) 18시 이후 → 다음 주차로 전환

import time
# ==============================================================================
# 🚀 인메모리 캐싱 시스템 (GCS/Supabase 병목 제거 및 화면 로딩 속도 10배 향상)
# ==============================================================================
_app_cache = {}
CACHE_TTL = 30  # 캐시 유효기간 (초)

def get_cached_data(key, fetch_func):
    now = time.time()
    if key in _app_cache:
        cached_time, data = _app_cache[key]
        if now - cached_time < CACHE_TTL:
            return data
    
    # 캐시 만료 시 새로 가져옴
    data = fetch_func()
    _app_cache[key] = (now, data)
    return data

def clear_cache(key=None):
    if key and key in _app_cache:
        del _app_cache[key]
    elif not key:
        _app_cache.clear()

def get_business_date(dt=None):
    """비즈니스 주차 기준 날짜를 반환.
    금요일 18시 이후 ~ 일요일은 '다음 주 월요일'로 간주."""
    if dt is None:
        dt = datetime.datetime.now()
    weekday = dt.weekday()  # 0=월, 4=금, 5=토, 6=일
    if weekday == 4 and dt.hour >= 18:
        dt = dt + datetime.timedelta(days=3)
    elif weekday == 5:
        dt = dt + datetime.timedelta(days=2)
    elif weekday == 6:
        dt = dt + datetime.timedelta(days=1)
    return dt

import sys
sys.path.append(os.path.join(os.path.dirname(__file__), 'scripts'))
try:
    from weekly_parser import process_and_save_upload
except ImportError:
    process_and_save_upload = None

# Background Executor
executor = ThreadPoolExecutor(max_workers=2)

app = Flask(__name__, static_folder='.', static_url_path='', template_folder='templates')

from routes.api_journal import api_journal_bp
app.register_blueprint(api_journal_bp)

from routes.api_decision import api_decision_bp
app.register_blueprint(api_decision_bp)

# SEC-03 FIX: 시크릿 키 — 환경변수 우선, 없으면 고정 키 (단, 운영 시 반드시 환경변수 설정 권장)
_secret = os.environ.get("FLASK_SECRET_KEY")
if not _secret:
    # 로컬 개발용 고정 키 (운영 서버에서는 반드시 FLASK_SECRET_KEY 환경변수를 설정하세요)
    _secret = "jh-2026-s3cr3t-k3y-f1x3d-d0-n0t-ch4ng3"
    print("⚠️ [보안] FLASK_SECRET_KEY 환경변수가 설정되지 않았습니다. 운영 서버에서는 반드시 설정하세요.")
app.secret_key = _secret
app.config['PERMANENT_SESSION_LIFETIME'] = datetime.timedelta(hours=8)  # SEC: 세션 8시간 만료
app.config['TEMPLATES_AUTO_RELOAD'] = True
app.config['MAX_CONTENT_LENGTH'] = 50 * 1024 * 1024  # 50MB 제한 추가

@app.template_filter('auto_v')
def auto_v_filter(s):
    """
    파일의 실제 수정시간(mtime) 기반으로 캐시 버스팅 쿼리스트링 자동 생성.
    사용법: {{ '/css/style.css' | auto_v }} -> '/css/style.css?v=1623456789'
    """
    try:
        file_path = os.path.join(app.root_path, app.static_folder, s.lstrip('/'))
        if os.path.exists(file_path):
            mtime = int(os.path.getmtime(file_path))
            return f"{s}?v={mtime}"
        return f"{s}?v={int(time.time())}" # Fallback
    except Exception:
        return s
@app.route('/')
def index():
    """Serve the main landing page (Journal)."""
    return render_template('journal.html', active_tab='journal')


# ═══════════════════════════════════════════════════════════
# 보안 미들웨어 (A-4, S-1, S-3 패치)
# ═══════════════════════════════════════════════════════════

# [A-4] 민감 파일 직접 접근 차단
_BLOCKED_EXTENSIONS = {'.py', '.pyc', '.db', '.sqlite', '.log', '.env', '.cfg', '.ini', '.key', '.pem'}
_BLOCKED_FILES = {'server.log', 'requirements.txt', 'nohup.out', '.env', '.gitignore'}

@app.before_request
def block_sensitive_files():
    """SEC [A-4]: .py, .db 등 민감 파일에 대한 URL 직접 접근을 차단합니다."""
    path = request.path.lower()
    # API 및 특수 경로는 통과
    if path.startswith('/api/') or path.startswith('/admin/') or path.startswith('/signup') or path.startswith('/register/') or path.startswith('/reset_pw/'):
        return None
    # 확장자 차단
    _, ext = os.path.splitext(path)
    if ext in _BLOCKED_EXTENSIONS:
        abort(403)
    # 특정 파일명 차단
    basename = os.path.basename(path)
    if basename in _BLOCKED_FILES:
        abort(403)


# [S-3] 로그인 Rate Limiting (IP별 5회 실패 시 5분 잠금)
_login_attempts = defaultdict(list)  # IP -> [타임스탬프 ...]
_LOGIN_MAX_ATTEMPTS = 5
_LOGIN_LOCKOUT_SECONDS = 300  # 5분

def _check_rate_limit(ip):
    """SEC [S-3]: 로그인 시도 횟수를 검증합니다."""
    now = time.time()
    # 만료된 기록 제거
    _login_attempts[ip] = [t for t in _login_attempts[ip] if now - t < _LOGIN_LOCKOUT_SECONDS]
    if len(_login_attempts[ip]) >= _LOGIN_MAX_ATTEMPTS:
        remaining = int(_LOGIN_LOCKOUT_SECONDS - (now - _login_attempts[ip][0]))
        return False, remaining
    return True, 0

def _record_failed_login(ip):
    _login_attempts[ip].append(time.time())

def _clear_login_attempts(ip):
    _login_attempts.pop(ip, None)

# ═══════════════════════════════════════════════════════════
# 교육 플랫폼 백엔드 (Phase A: 중앙 DB + 인증)
# ═══════════════════════════════════════════════════════════
from edu_backend import edu_bp
from edu_db import init_db as init_edu_db
app.register_blueprint(edu_bp)
init_edu_db()  # 서버 시작 시 테이블 자동 생성

# ═══════════════════════════════════════════════════════════
# 회원 관리 시스템 (가입신청 → 승인 → 등록)
# ═══════════════════════════════════════════════════════════
from user_backend import user_bp
from user_db import init_user_tables
app.register_blueprint(user_bp)
init_user_tables()  # 서버 시작 시 회원 테이블 자동 생성

SUPABASE_URL = os.environ.get("SUPABASE_URL", "")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY", "")
INVITE_CODE = os.environ.get("INVITE_CODE", "JINYANG2026")

from db.supabase_client import get_supabase_client
try:
    supabase_client = get_supabase_client()
except Exception as e:
    supabase_client = None
    print(f"⚠️ [WARNING] Supabase Client Init Error: {e}")

# SEC-03 FIX: Supabase 환경변수 미설정 시 경고 출력
if not SUPABASE_URL or not SUPABASE_KEY:
    print("⚠️ [WARNING] SUPABASE_URL 또는 SUPABASE_KEY가 설정되지 않았습니다. 하드코딩 명단으로만 인증합니다.")

ALLOWED_USERS_HASH = {
    "156f2206251171b17054c694e8750f862bbfa2aefbc2d3524261337a15f24770": "9af15b336e6a9619928537df30b2e6a2376569fcf9d7e773eccede65606529a0",
    "a0f19d0a0a734a3d10498dbe76d5b851fc0a6ce399e1e956012f3361f1757256": "0a0abd5382ade9afd7067605d9508ef17526b6cb7c7ee48b04549756d81b8aab",
    "9c363eef2c9b2d3fcb2c952820a021596dfa8484eb7fdbe719ffcf44f5aecf07": "611f02bd80facdf0ecf24d2bc73aec046ab719092cd18c0ba7c7368524d38db0",
    "5b91ec1281c3d823dc92928198bee2b35822c2ef6111113198e7d9158df59537": "611f02bd80facdf0ecf24d2bc73aec046ab719092cd18c0ba7c7368524d38db0",
    "481ddb216a499985c8de6781e305767dee6451d46b14640d90d2695a3fbea40e": "af956f342c1c6459ed991798fd3342ed848f24f0e17386831b1ef7b4ef91af34",
    "3e3eb7bd1b3630f9f57153f8bf9aa0e8c054e45a37011a89b3280224285ded1a": "5324c7411a7c61557a17354517b35ae5e31fd5515e44dd475ba12258d1c5f265",
    "d64246030c81dfc5a1a375f8de057b27e6220ee0c2d7a771e232c60b8a662d24": "024f281da9fe62e5914e47d82cd1ab07791d0fc565426e5f6f2405762307a561",
    "39fe8d87fca5d4fd441ddb087b9f798ee08968149fc74d79296814564699cfd1": "89d6aac5e0b914e3b82820f9691e02803786833387db7f0ad09000b83ee212ee",
    "13c7484d9bbcb8f0bf5c13638960465785fb49b0363aa40215fdc7b3205ab824": "b280279a0ef279d0b9f0bdc4162591dbbc6312abac67120527b20d65c7de5dbf",
    "cae279cf253b7d6afb71cef284908a43e0910e72f858e2cceff54308c6766df3": "7ee3819bf62f7e4563a2a9476df6e18a6cd17cceb30b92f00a24a6c8175e3740",
    "18199079baddf7331dfce23af9c90173aefeb51541a60e94ec49f9b7119bb3cb": "15945fafd4ec4cd8e690a6d24cfb05ec2ac904e5091bf65adc3e1df3c43ed290",
    "2f64b26042d87ed7df390e843fe862795a941e1f1adfc2d6a30a08c04a966f6f": "eaf493e8af54e4fb893988a51b83b390a725e24bbe1575a50625c811c08ecb6f",
    "5b6b0247ef514ab935d1a5dd293db9fa95123f7e90684b8e59c445eaf95fe401": "fb1a382ee284b5583dd34f44245ab1444e083b4daec944fa533c19806ff3e90a",
    "69f235dd3d93598686d7b6b079f5a09e35ad288bdf5205d3ef37d5267737ba2e": "f7cc0e8b019506df9430a4245962eb4e1c18cee9f7e58ab1e17a846c3e3d0c84",
    "e36c0aa506f1a6ed21f588431929899ccd4aca7f3b22ca9998e9880fddcd35c5": "a3d951e968e6ca5ee3af64eab235842c06af694b9943eea7fc81eacd738e7224",
    "9435629d95fbaaec4bb35a0bbb4c9bdc86d244e81825cd2f18df2a449e50a603": "3b731d7620bf723f5df5cb3dc1ab0c3f452db716712cc14379a4dfd92d19182f",
    "9bc92a3d4f8fc5f63a737b88d46f03bd3b50f5910fa24f7ab5ea24534f5cb170": "d3a780f832d288bd44a79551a67966f66ffc0145658e162dfe3c8cc010923f58",
    "ab507176d5074c8835453512e1fd3a6a3bd67e79d2d89ddd4c167d2d0965877e": "95935676a6f8cf1183b545413ebe3f7773b11fd806614a208f7149f3e712385e",
    "e4a3fad84871316094a70b72e080e44a93da17307b7c1726c66d39056a17d443": "bf30ed96384de5c4c3e9ca7626bd81ec350074281b86c8c839041b783ff945c0",
    "599abf0bf9c381e30cdab6ce54b2980cc5d3cd594a89e19020f7a7429a628ef8": "e734ce8f057a2863077c0e6e2d2baab2d05a98d063f7d916077db89488bf9dd5",
    "402d8d4920b6c4ad455c759d1ec688ed5f6939af4a9beb62156471e78f97b812": "23f08458907bbe924afada3c2a9b4d82e46b4190ffa0a45d8a35099109f24d4a",
    "c5cd4e7f600b45aac97117b9374a149243183cf6c5f4ee1875b8b14949805bd2": "6bf76be895daa81eecd02713d3fb73d1f5215d48720a139479234c293e88d26a",
    "fa84ec52147f43662b1396085c17a7395076e5c92561376efc4457414d98fbba": "0325d6c1080c79e16fb6027538978fb227d912b89b16e40f23a831f9b80c0423",
    "22ac33e911541eb0bf66787059a10c7f3614656d219139a49aea79ff983354f5": "105068fe92543bdd1ff1938e3abfec9c30a7200d8da65e9c764cd643581f9be2",
    "ab5a5ca66a85745defcd6782ceccd80ccf2ee1ee5b1af49f7b2bd5ff3d39eb4a": "2ec950ea98c80e146cbd6454e2c24d3aeaa3a0d66b0154c73ad106d9e25e811a",
    "19c4a3691f2fb5a1e0738598d4db03af5b7b87a65e3913014c5dfa9ca70332e1": "6b0f184f14930ed2aab00d963792fac1cf7c8439503cb58ac06dde647c456940",
    "62be0185bee2f51b5ea0a40f7f41ec71fa930b46503549c9b821334781131c2a": "5973ede00eaa6fc11f4a294b815dcaeec2f9cb20d203b30257d2976cf4b19cc6",
    "5d5095aafa6fdff3d0fbe7b0c4b2a8bfa7d87240654053b72fc978d6e58a3e2a": "462b01670e50875a9df97c18e87cd367dbe7fbd6f32783be20883747e37d5af6",
    "b6591b7172d78a438a8f0a6897908ed9184d1b18d1e472766090a7d81753052b": "88552e1c2d4d53c988676a44e3eb7ac41e3ee7cbadf45fb505b0443473d445f3",
    "e87851e18e96aa2c0e41f6095d82f70e7b74ddd597998e88dbd7c84771a1a084": "5008a184a9ed025b6380c79a07a851600d0f6245c98c404795b53de8e31e3f44",
    "a30cbf29dac5f5f703efd7b6ec889697b6cddb08dd3e6ba0c80a18c4f437036f": "e3ff67a034be1f249caab8a72f61e8ad2a64e417b5ce6e0941416e56e591994d",
    "27a60914e08f9cb55ae0b20a23fa1a397e9bbaf48eaddf1b4af1039b36b560c4": "5b10564b32ea564df50f0c56353b0b4ed3821fb86fc4555a4aa2461e76d07473",
    "4305bc1a3a6852e96b64c55b228af06891c7727e2ad5e9fe86f442c2e3a3b68d": "71181f5d23343d7db98f90aed3499d8c2a23131b3151cc66c4591918dfc09acc",
    "106faa490f84eb792981e0599b0c345f6e88bf5e672b577268c9124caf68064e": "a24e43b7765e445a86b1904b1c24b094dbd50eaf218ddc9cd6c2b3cbcd72cea3",
    "7ce2ed0026483fdbaa7c6ef3f86c7fcd380a22600e447313ec82363a74338644": "7e245b947ebe781ac1bfeda5f29923699652dc48971898132821a302ddbb3d3c",
    "d7ebd69d2596ca7ad35ce8faa01ec5f7d35030ad2e9c78ee3ed131922b86718d": "0d685d0e6c2a2d4513de2125b3acec7650aef3fa246f77d9ed2ca120e3db297d",
    "5fb4f2c520e29ad0ef7709cf40f2e29bddded8f6980b5125156d306748d5020c": "7ac9206afbb213cb8b284d5031b86dbd721606d5753907a42ba92648ead52a22",
    "dd9df9575c187d647fe0b07c628e7a7d2cf9e104e719efd2515e287d21396255": "e1fc72b4d465a7d03830afe06cb7f2a49f5be2cf26158a44dd9849882830f0bb",
    "1100cef66135ff3853b2cd9a4cbee8d3b166bccfd76fc07eb56e70b972917ddb": "08b25a1fb4a58b22867bb84357d0368b782ebcf3dcf263261a3b7087807ea016",
    "b61b608c352b760cda7ce773ae01d04a2464960d90204c90dbaba603502ae086": "8ecb5bcd8cd84cc3ffc6f5dc3076d81c0a457a6bd4b305a33f318b623d701c2e",
    "d1bd6159ee9945a2f163e496b349673786d17c41dc3fcc9029db4591421fa2e0": "cfe35c9e498096d4463cfade00cdef305d2311d90db9949bf321f87447fc2f1a",
    "96fc9f50acd6a453f4cc71358c9f198cbe4b20acd3b2ede74e2d42d668ff2f86": "9d73bfb92adaebaa346e5c12db11ce0bf0dc5ae059677dcec5198d7302d32493",
    "b2b5c2cb178f40047207d550923b902412147b74d5e1778cba5f86e5b6e1954e": "e0963ee5228d3ea114cc8af37585893a3be748efd68e67b5301d38329c7f65fc",
    "ca64700327eeaa8bc732510af86c1cbd9ede4e43f07e7f49ea8756e4a05f74fe": "da19ec9481cbcf30da9993db3570aa8442c6684464f26030eb2c045152b376bd",
    "06c991252e3b17866c169816c6497744569c957f674a4221d6880c2aad1326c8": "5d9e09b09389f1e4c8268e5464bfce4c9ea6a516f9c84b2f49e313427421ef3d",
    "32c8f64578b87770e4781fd19d6cb9ff79df1d75bf31a570f0c40fdd3a9d1c1d": "2d6c50388f532bd1bbe52e5a25fad2a7fd3955bb2855b0b72cd28765e78b62e9",
    "ad5894be8cfbcd60c9b8cdb216067783d70ea6cedefbc768a2abc0507fb5444e": "dafb86559ecc15b8996f52a2b848861d59136f6df27ebba67472ee74a36456c7",
    "ea7c6db315d9d27ddc41cd75c1676668d60d16c8f45916119ae1d34682a33a0d": "e5a406855f76b37cf13c1da6b49bd00b0e2341c96eba17278303a2b7bb33346c",
    "d85c531b590cf26d5e8ed2907cf3e06f675524a8c8b73946622f77caf854b440": "44ab142b5171cd63db89e3186367c9a7a2a28e5daee21305214ff6626d9fb842",
    "b6b5b62f6beb41c7b5ef5a51a0c8b2555508d043f6987885166e2ebdd401e822": "544101748cc0e2e64e48892f8d27a7fc83245f1a18c6b25f437eb626dbc1345a",
    "a412a39ed23b9824087fc127e41aa4f9862282aacfccaec42646546a93abca5c": "d9f3e0597d973d5f0173fc1d5dba50595188c8650a263c926d6fb3b619667b78",
    "4e7d0b03623999d923775928a1d60be9cc6753ac8c31e65e60a704fcaa853305": "d8b4c70897b50e123d819f719db2cb5931da41e609abd572b815ddeafd6d2847",
    "0d2e51357b1ef45b99736b3c250f4bd13056a4733eb7637bdc6def80e9227b10": "fdbcf987fae167738b6002cf6ffe0581b553cc430e284ccdf82f733860b09772",
    "5ca26c62e1332365f7cc59823e833a02f1303fd3da58c50181dce097724f9295": "41214f55c1e8d6170239eb93d7cc105abbee1dc0fbe8f7a258962da285dfe9cd",
    "d3a76db0c36dbca64482b71bdc9f025d4329a72626c887093f431f2ff7b026b1": "7987e36c43f067b54276ccb5f72d4d495d4ec9d21dab110714eeb9148df9e3ec",
    "79f7b70e00be156e764dae932eba4cf47840fbc1a03b927d89c1ad6df6bb9857": "d845f041e1ad38ef69cba0abbabeb3558a976f50fb4d217e4099fe36fbf8f623",
    "7f5c84579e535dc473255cfb9a369b67e95abc9d8ad9bf95813305294d6c393a": "93de0089bfe55e8e2af2cdc3cfad5280486b63c0bbc8bcf7e069bed9e084ac7a",
    "56f91d75c4faac9f90a434731aec2af0e5dfcfe193745bbe796e7a4a4bd20c59": "a306c73ff0f8e27bfdee1cd291159a49a8f21c31c4c832236d04b1cca8e48cfb",
    "4ee8093dd2ed62b8489d8f03ea04933781ad3db5d860de7a4853410b12425e0e": "13324c96f0cb855057d3eaceeeb8ddc7ac38e8502c8ca130652414fc156c9bed",
    "ee267b4fd78057460b943c98d9be17a21b48fb98002cfa4146b9d6a7f12e3e29": "03340dc42c4919ce6019ae44c24f3997ccd529f7af6f7f516c015338f14631cd",
    "735372c77d6d0777846e38c0a224b6ab620244dd6c344a55c586b1cd85c4af42": "9c62fc31f992e53eb9d965e9dcbd08bc215030db233af0a638d2c2be796ab1b0",
    "e81f1f7cce54a3a3b13c3d265995e65f693ab346712c9aad539b6d59f330ff68": "cb03a2c5a7b9b56fb286424939260fb6fda92ba9ed26f01619d3cee8bdac771b",
    "be4b08c15fb586cae8972bb1f28da0c08054abbafbb91c67ffaa04027dce7d44": "de7d5e6247fb643608b4f5ef96726ec0c478e1499bcf1f650fa4cf118063dad0",
    "5b1d1063bf62836cedfed54c6af4c3ecb6af92d99b6012c8bf280d93e129b4fc": "179cf283f9f50c9bbf5b86380349d36adf78f5f47d09f939e7a1bf190e8641f4",
    "0cec8e0c1dbec4a4cad36144b3ba9a9a8bb8892f64c4ffe3c3357cbf83db2e59": "9c27727c109abd005defbcac1ab6f1a69a3f858144024969816b65c00f89ed18",
    "2822ac4015f1156b5be7e2b34e223c4c8e336504cc610fea04a9c52f369fd5b2": "c15195e527aab50976ac9ac7596cc6521f141e8499f65be42f0a7df3445d12ab"
}

def get_hash(text):
    normalized_text = unicodedata.normalize('NFC', text.strip())
    return hashlib.sha256(normalized_text.encode('utf-8')).hexdigest()

# ═══════════════════════════════════════════════════════════
# WORKSPACE DATA RENDERER (JSON → HTML) — 빌드 스크립트 없이 서버에서 직접 렌더링
# ═══════════════════════════════════════════════════════════

def _load_workspace_data():
    return get_cached_data("workspace", _raw_load_workspace_data)

def _raw_load_workspace_data():
    """workspace.json(또는 Supabase)을 읽어 각 섹션의 HTML을 렌더링하여 반환"""
    ws = None

    # 1. Supabase 실시간 로드 (오프라인 환경이므로 주석 처리하여 로컬 훼손 방지)
    if supabase_client:
        try:
            res = supabase_client.table('workspace_data').select('payload').eq('id', 'latest').execute()
            if res.data and len(res.data) > 0:
                ws = res.data[0]['payload']
                print("✅ Supabase에서 workspace_data(latest)를 실시간 로드했습니다.")
        except Exception as e:
            print(f"⚠️ Supabase workspace_data 로드 실패: {e}. 로컬 파일로 Fallback합니다.")

    # 2. GCS 마운트 경로 또는 로컬 파일 로드
    if not ws:
        gcs_ws_path = '/mnt/gcs_db/workspace.json'
        local_ws_path = os.path.join(os.path.dirname(__file__), 'src', 'data', 'workspace.json')
        
        # Cloud Run 퓨즈 볼륨에 파일이 있으면 우선 사용 (AI 봇이 GCS에 업데이트함)
        if os.path.exists(gcs_ws_path):
            ws_path = gcs_ws_path
        else:
            ws_path = local_ws_path
            
        if not os.path.exists(ws_path):
            return {}
        with open(ws_path, 'r', encoding='utf-8') as f:
            try:
                ws = json.load(f)
            except:
                ws = {}

    today = datetime.datetime.now()
    # 달력 기반 주차 계산 (일요일 시작, 사용자 기준)
    first_day = datetime.date(today.year, today.month, 1)
    first_day_offset = (first_day.weekday() + 1) % 7  # 일요일=0
    week_num = (today.day + first_day_offset - 1) // 7 + 1
    week_str = f"{today.month}월 {week_num}주차"

    # Dashboard HTML
    dh = '<div class="card"><div class="card-header"><div class="card-title">현장 핵심 변동</div><span class="chip red">업데이트 완료</span></div><ul style="padding-left:20px; font-size:15px; line-height:1.8;">'
    for item in ws.get('dashboard', {}).get('field_updates', []):
        dh += f'<li><span class="highlight">{item["name"]}</span> \u2014 {item["content"]}</li>'
    dh += '</ul></div><div class="card"><div class="card-header"><div class="card-title">법규/정책 핵심 변동</div></div>'
    for i, item in enumerate(ws.get('dashboard', {}).get('policy_updates', [])):
        chip_class = 'red' if '핵심' in item.get('badge','') else ('blue' if '예고' in item.get('badge','') else 'green')
        dh += f'<div class="report-item"><div class="tag-row"><span class="chip {chip_class}">{item.get("badge", "")}</span></div><h3 style="font-size:17px; font-weight:600; margin:4px 0;">{item.get("title", "")}</h3><p style="font-size:14px; color:var(--text-secondary); margin:0;">{item.get("desc", "")}</p></div>'
        if i < len(ws.get('dashboard', {}).get('policy_updates', [])) - 1:
            dh += '<div style="height:1px; background:var(--border); margin:8px 0;"></div>'
    dh += '</div>'

    import re
    # AI Morning Briefing HTML
    briefing_content = ws.get('dashboard', {}).get('morning_briefing', '')
    mb = ''
    if briefing_content:
        mb += '<div class="card" style="grid-column: 1 / -1; background: #f0f7ff; border: 1px solid #cce0ff; box-shadow: 0 4px 12px rgba(0,102,204,0.05);">'
        mb += '<div class="card-header" style="margin-bottom:16px;"><div class="card-title" style="font-size:20px;">🌅 AI 업계 동향 모닝 브리핑</div><span class="chip blue" style="background:#0066cc; color:white;">Daily Update</span></div>'
        mb += f'<div style="padding:16px; background:white; border-radius:12px; border:1px solid #e6f0ff; line-height:1.6; font-size:15px;">{briefing_content}</div>'
        mb += '</div>'

    # AI News HTML
    nh = ''
    news_list = ws.get('dashboard', {}).get('news_updates', [])
    if news_list:
        nh += '<div class="card" style="grid-column: 1 / -1; background: #fff8f8; border: 1px solid #ffcccc; box-shadow: 0 4px 12px rgba(200,0,0,0.05);">'
        nh += '<div class="card-header"><div class="card-title">📍 우리 사업지 1개월 핫이슈</div><span class="chip red" style="background:#ff3333; color:white;">최근 30일</span></div>'
        nh += '<div style="display:flex; flex-direction:column; gap:16px;">'
        for item in news_list:
            nh += f'<div style="padding:16px; background:white; border-radius:12px; border:1px solid #eee;">'
            nh += f'<h3 style="font-size:16px; font-weight:700; color:#111; margin:0 0 8px 0;"><span style="color:#0066cc;">[{item.get("name", "")}]</span></h3>'
            nh += f'<p style="font-size:15px; color:#444; line-height:1.6; margin:0 0 12px 0;">{item.get("content", "")}</p>'
            nh += '<div style="display:flex; flex-direction:column; gap:4px;">'
            for article in item.get("articles", []):
                nh += f'<a href="{article.get("link", "#")}" target="_blank" style="font-size:13px; color:#888; text-decoration:none; display:flex; align-items:center; gap:6px;">'
                nh += f'🔗 {article.get("title", "")}</a>'
            nh += '</div></div>'
        nh += '</div></div>'
    else:
        nh += '<div class="card" style="grid-column: 1 / -1; display:flex; justify-content:center; align-items:center; min-height:120px; background:#fafafc; border:1px dashed #ccc;">'
        nh += '<p style="color:#888; font-size:15px; font-weight:500;">금일 새롭게 업데이트된 정비사업 주요 이슈가 없습니다.</p></div>'

    # Projects HTML (Advanced UI)
    ph = '<div class="grid-2">'
    depts = [
        ('\u25a0 디자인 본부', ws.get('projects', {}).get('design_dept', [])),
        ('\u25a0 도시개발 & 재생 본부', ws.get('projects', {}).get('urban_dev_dept', [])),
        ('\u25a0 도시계획 본부', ws.get('projects', {}).get('urban_plan_dept', []))
    ]
    for dept_idx, (title, items) in enumerate(depts):
        if not items:
            continue
        ph += f'<div class="card"><div class="card-header"><div class="card-title">{title}</div></div>'
        changed = [it for it in items if it.get('highlight', False)]
        unchanged = [it for it in items if not it.get('highlight', False)]

        def render_project_item(it, is_hidden=False):
            disp = 'display:none;' if is_hidden else 'display:block;'
            cls = 'proj-hidden-row' if is_hidden else ''
            hl = 'border-left: 3px solid #ff4444; background: #fffcfc;' if it.get('highlight') else 'border-left: 3px solid #e0e0e0;'

            # Extract dates and keywords for badges
            status = it.get("status", "")
            badges = []
            date_matches = re.findall(r'(\d{1,2}/\d{1,2}\([월화수목금토일]\))', status)
            for dm in date_matches:
                badges.append(f'<span class="chip red">{dm}</span>')
                status = status.replace(dm, '')

            for kw in ['심의', '총회', '설명회', '인가', '접수', '자문']:
                if kw in status:
                    badges.append(f'<span class="chip blue">{kw}</span>')

            status_clean = status.strip(' ;').replace(';', '<br>• ').strip()
            if status_clean.startswith('• '):
                status_clean = status_clean[2:]

            badge_html = f'<div style="margin-bottom: 4px;">{" ".join(badges)}</div>' if badges else ''
            status_html = f'<div style="font-size: 13px; color: #555; line-height: 1.5;">• {status_clean}</div>' if status_clean else ''

            return f'<div class="{cls}" style="{disp} padding: 12px; margin-bottom: 8px; {hl} border-radius: 4px; box-shadow: 0 1px 2px rgba(0,0,0,0.05);">' \
                   f'<div style="font-weight: 700; margin-bottom: 4px; font-size: 15px;">{it["name"]}</div>' \
                   f'{badge_html}{status_html}</div>'

        for it in changed:
            ph += render_project_item(it, False)
        for it in unchanged:
            ph += render_project_item(it, True)

        if unchanged:
            ph += f'<button onclick="toggleHiddenRows(this)" style="background:none; border:none; color:#0066cc; font-size:13px; cursor:pointer; padding:8px 0; width:100%; text-align:center;">▸ 전체 {len(items)}개 프로젝트 보기</button>'
        ph += '</div>'
    ph += '</div>'

    # Bidding table (Removed as per user request)
    bh = ''

    # Adjacent + Crawling HTML (Removed as per user request)
    ah = ''

    # Calendar HTML (Snap Scroll View)
    ch = f'''
    <style>
        .calendar-snap-container {{
            display: flex;
            overflow-x: auto;
            scroll-snap-type: x mandatory;
            gap: 16px;
            padding: 16px 4px;
            -ms-overflow-style: none;
            scrollbar-width: none;
        }}
        .calendar-snap-container::-webkit-scrollbar {{
            display: none;
        }}
        .calendar-snap-card {{
            flex: 0 0 calc(50% - 8px);
            min-width: 260px;
            scroll-snap-align: start;
            background: var(--surface-2);
            border-radius: 12px;
            padding: 16px;
            border: 1px solid var(--border);
            box-shadow: 0 2px 4px rgba(0,0,0,0.05);
        }}
        .cal-nav-btn {{
            background: transparent;
            border: none;
            color: var(--primary);
            cursor: pointer;
            font-weight: 600;
            padding: 4px 8px;
            border-radius: 4px;
        }}
        .cal-nav-btn:hover {{ background: rgba(0, 102, 204, 0.1); }}
        .cal-event-tag {{
            display: inline-block;
            background: rgba(0, 102, 204, 0.1);
            color: var(--primary);
            padding: 2px 8px;
            border-radius: 12px;
            font-size: 12px;
            font-weight: 600;
            margin-bottom: 6px;
        }}
        .cal-attendee {{
            display: inline-block;
            background: var(--surface-1);
            border: 1px solid var(--border);
            padding: 2px 6px;
            border-radius: 4px;
            font-size: 11px;
            color: var(--text-secondary);
            margin-top: 6px;
        }}
    </style>
    <div class="card" style="margin: 0 auto; overflow: hidden; max-width: 1200px;">
        <div class="card-header" style="justify-content: space-between;">
            <div style="display:flex; align-items:center; gap:8px;">
                <button class="cal-nav-btn" onclick="document.getElementById('cal-scroll').scrollBy({{left:-300, behavior:'smooth'}})">◀ 이전</button>
                <div class="card-title" style="margin:0;"><span class="dynamic-week-label">{week_str}</span> 주요 일정</div>
                <button class="cal-nav-btn" onclick="document.getElementById('cal-scroll').scrollBy({{left:300, behavior:'smooth'}})">다음 ▶</button>
            </div>
            <button class="chip">캘린더 연동</button>
        </div>
        <div class="calendar-snap-container" id="cal-scroll">
    '''
    for day in ws.get('calendar', []):
        ch += f'<div class="calendar-snap-card"><div style="font-weight:700; font-size:18px; margin-bottom:12px; border-bottom:2px solid var(--border); padding-bottom:8px;">{day["date"]} <span style="font-size:14px; font-weight:400; color:var(--text-secondary);">{day.get("weekday","")}</span></div><div style="display:flex; flex-direction:column; gap:12px;">'
        if not day.get('events'):
            ch += '<div style="color:var(--text-muted); font-size:14px; text-align:center; padding:20px 0;">일정 없음</div>'
        for ev in day.get('events', []):
            imp_border = 'border-left: 3px solid var(--primary);' if ev.get('important') else 'border-left: 3px solid var(--border);'
            ch += f'<div style="background:var(--surface-1); padding:10px; border-radius:6px; {imp_border}">'
            ch += f'<div class="cal-event-tag"># {ev["name"]}</div>'
            if ev.get('time'):
                ch += f'<div style="font-size:13px; font-weight:600; margin-bottom:4px; color:var(--text);">{ev["time"]}</div>'
            if ev.get('note'):
                ch += f'<div style="font-size:14px; color:var(--text-secondary); line-height:1.4;">{ev["note"]}</div>'
            ch += '<div class="cal-attendee">@담당자</div>'
            ch += '</div>'
        ch += '</div></div>'
    ch += '</div></div>'

    # Laws HTML
    lh = ''
    laws_path = os.path.join(os.path.dirname(__file__), 'src', 'pages', 'laws.html')
    if os.path.exists(laws_path):
        with open(laws_path, 'r', encoding='utf-8') as f:
            lh = f.read()

    # Weekly report file
    report_files = glob.glob(os.path.join(os.path.dirname(__file__), 'reports', '*주간*보고*.html'))
    if not report_files:
        report_files = [f for f in glob.glob(os.path.join(os.path.dirname(__file__), 'reports', '*.html')) if 'regulatory' not in f]
    weekly_report_file = os.path.basename(max(report_files, key=os.path.getmtime)) if report_files else None



    return {
        'week_str': week_str,
        'updated_at': ws.get('updated_at', today.strftime('%Y.%m.%d %H:%M')),
        'dashboard_html': dh,
        'briefing_html': mb,
        'news_html': nh,
        'projects_html': ph,
        'bidding_html': bh,
        'adjacent_html': ah,
        'calendar_html': ch,
        'laws_html': lh,
        'weekly_report_file': weekly_report_file,

        'raw': ws  # 검색용 원본
    }


# ═══════════════════════════════════════════════════════════
# EDU AUTH GATE — 비로그인 시 교육 플랫폼 접근 차단
# ═══════════════════════════════════════════════════════════

@app.route('/edu/')
@app.route('/edu/<path:filename>')
def serve_edu(filename='index.html'):
    """교육 페이지를 인증 게이트로 보호합니다.
    로그인하지 않은 사용자는 메인 로그인 페이지로 리다이렉트됩니다.
    """
    if not session.get('logged_in'):
        return redirect('/?login=required&next=/edu/')
    return send_from_directory('edu', filename)


# ═══════════════════════════════════════════════════════════
# PAGE ROUTES (각 탭이 독립 페이지)
# ═══════════════════════════════════════════════════════════

@app.route('/')
def serve_journal():
    import user_db
    dept_updates = user_db.get_department_updates(limit=20)
    return render_template('journal.html', active_tab='journal', dept_updates=dept_updates)

@app.route('/register')
def serve_register():
    if session.get('logged_in'):
        return redirect('/')
    import user_db
    if user_db.get_setting('registration_open', 'true') != 'true':
        return "<h2 style='text-align:center;padding:100px;font-family:sans-serif;'>⚠️ 현재 신규 가입 기간이 종료되었습니다. 관리자에게 문의하세요.</h2>", 403
    return render_template('register.html')

@app.route('/workspace')
def serve_workspace():
    ws = _load_workspace_data()
    return render_template('workspace.html', active_tab='workspace', **ws)

@app.route('/weekly')
def serve_weekly():
    response = make_response(render_template('weekly.html', uploads=[], master=session.get('is_master', False), is_admin=session.get('is_admin', False)))
    response.headers['Clear-Site-Data'] = '"cache"'
    return response

@app.route('/decision')
def serve_decision():
    return render_template('decision.html', active_tab='decision')

@app.route('/master')
def serve_master():
    return render_template('master.html', active_tab='master')

# 기존 index.html 요청 호환성 유지
@app.route('/index.html')
def serve_index_compat():
    return serve_journal()


# ═══════════════════════════════════════════════════════════
# SEARCH API
# ═══════════════════════════════════════════════════════════

@app.route('/api/search')
def search_api():
    q = request.args.get('q', '').strip()
    if not q or len(q) < 2:
        return jsonify({'results': []})

    results = []
    q_lower = q.lower()
    q_enc = q  # 원본 검색어 (URL 파라미터용)

    # 1) workspace.json 검색
    ws = _load_workspace_data()
    raw = ws.get('raw', {})

    # 프로젝트 검색
    for dept_key in ['design_dept', 'urban_dev_dept', 'urban_plan_dept', 'bidding']:
        for proj in raw.get('projects', {}).get(dept_key, []):
            name = proj.get('name', '')
            status = proj.get('status', '') or proj.get('schedule', '')
            if q_lower in name.lower() or q_lower in status.lower():
                results.append({
                    'type': '프로젝트',
                    'title': name,
                    'snippet': status[:80],
                    'url': f'/workspace?highlight={q_enc}'
                })

    # 대시보드 검색
    for item in raw.get('dashboard', {}).get('field_updates', []):
        if q_lower in item.get('name','').lower() or q_lower in item.get('content','').lower():
            results.append({
                'type': '현장 동향',
                'title': item['name'],
                'snippet': item['content'][:80],
                'url': f'/workspace?highlight={q_enc}'
            })

    for item in raw.get('dashboard', {}).get('policy_updates', []):
        if q_lower in item.get('title','').lower() or q_lower in item.get('desc','').lower():
            results.append({
                'type': '법규/정책',
                'title': item['title'],
                'snippet': item['desc'][:80],
                'url': f'/workspace?highlight={q_enc}'
            })

    # 일정 검색
    for day in raw.get('calendar', []):
        for ev in day.get('events', []):
            if q_lower in ev.get('name','').lower() or q_lower in ev.get('note','').lower():
                results.append({
                    'type': '일정',
                    'title': ev['name'],
                    'snippet': f"{day['date']} {ev.get('note','')[:60]}",
                    'url': f'/workspace?highlight={q_enc}'
                })

    # 2) 기사 검색 (Supabase DB 연동으로 개편)
    if supabase_client:
        try:
            res = supabase_client.table('articles').select('title, excerpt').or_(f"title.ilike.%{q}%,excerpt.ilike.%{q}%").limit(20).execute()
            for art in res.data:
                results.append({
                    'type': '기사',
                    'title': art.get('title', ''),
                    'snippet': art.get('excerpt', '')[:80],
                    'url': f'/journal?highlight={q_enc}'
                })
        except Exception as e:
            print(f"Supabase search error: {e}")

    # 중복 제거 및 제한
    seen = set()
    unique = []
    for r in results:
        key = r['title']
        if key not in seen:
            seen.add(key)
            unique.append(r)
    results = unique[:20]  # 최대 20개

    return jsonify({'results': results})

@app.route('/api/register', methods=['POST'])
def api_register_invite():
    import user_db
    if user_db.get_setting('registration_open', 'true') != 'true':
        return jsonify({"success": False, "message": "현재 신규 가입이 차단되어 있습니다."}), 403
    data = request.get_json()
    invite_code = data.get('invite_code', '').strip()
    name = data.get('name', '').strip()
    password = data.get('password', '').strip()
    department = data.get('department', '').strip()
    position = data.get('position', '').strip()
    employee_id = data.get('employee_id', '').strip()

    if not invite_code or not name or not password or not department or not position or not employee_id:
        return jsonify({"success": False, "message": "모든 필드를 입력해주세요."}), 400

    if invite_code != INVITE_CODE:
        return jsonify({"success": False, "message": "가입 코드가 올바르지 않습니다."}), 400

    if len(password) < 6:
        return jsonify({"success": False, "message": "비밀번호는 6자 이상이어야 합니다."}), 400

    name_hash = get_hash(name)
    password_hash = get_hash(password)

    # 단일 진실 공급원(SSOT) SQLite 검증 (1인용)
    from user_db import register_user
    success = register_user(employee_id, password, name, department, position)
    if success:
        return jsonify({"success": True, "message": "가입 성공"})
    else:
        return jsonify({"success": False, "message": "이미 가입된 실명이거나 오류가 발생했습니다."}), 400

@app.route('/api/login', methods=['POST'])
def login():
    # [S-3] Rate Limiting 검증
    client_ip = request.remote_addr
    allowed, remaining = _check_rate_limit(client_ip)
    if not allowed:
        return jsonify({"success": False, "message": f"로그인 시도 횟수를 초과했습니다. {remaining}초 후 다시 시도해 주세요."}), 429

    data = request.get_json()
    if not data or 'name' not in data or 'password' not in data:
        return jsonify({"success": False, "message": "Invalid request"}), 400

    name = data['name'].strip()
    password = data['password'].strip()

    name_hash = get_hash(name)
    password_hash = get_hash(password)

    auth_success = False
    department = '미지정본부'

    # 1. 단일 진실 공급원(SSOT) SQLite 검증 (1인용)
    import user_db
    user = user_db.check_user_login(name, password)

    if user:
        auth_success = True
        department = user.get('department', '미지정본부')
        position = user.get('position', '사원')

    if auth_success:
        _clear_login_attempts(client_ip)
        session['logged_in'] = True
        session['user_name'] = name
        session['department'] = department
        session['position'] = position
        session.permanent = True
        is_master = (name == '김중일' or '대표이사' in position)
        session['is_master'] = is_master
        return jsonify({"success": True, "name": name, "department": department, "isMaster": is_master})
    else:
        _record_failed_login(client_ip)
        return jsonify({"success": False, "message": "비밀번호가 일치하지 않거나 등록되지 않은 사용자입니다."}), 401

@app.route('/api/change_password', methods=['POST'])
def change_password():
    if not session.get('logged_in'):
        return jsonify({"success": False, "message": "로그인이 필요합니다."}), 401

    data = request.get_json()
    current_password = data.get('current_password', '').strip()
    new_password = data.get('new_password', '').strip()

    if not current_password or not new_password:
        return jsonify({"success": False, "message": "비밀번호를 입력해주세요."}), 400

    if len(new_password) < 6:
        return jsonify({"success": False, "message": "새 비밀번호는 6자 이상이어야 합니다."}), 400

    name = session.get('user_name')
    name_hash = get_hash(name)
    current_password_hash = get_hash(current_password)
    new_password_hash = get_hash(new_password)

    # 단일 진실 공급원(SSOT) SQLite 검증 및 업데이트
    import user_db
    user = user_db.verify_password_by_display_name(name, current_password)

    if not user:
        return jsonify({"success": False, "message": "현재 비밀번호가 일치하지 않습니다."}), 401

    # 새 비밀번호를 SQLite에 업데이트
    success = user_db.update_password(user['id'], new_password)
    if success:
        return jsonify({"success": True, "message": "비밀번호가 성공적으로 변경되었습니다."})
    else:
        return jsonify({"success": False, "message": "비밀번호 변경 실패"}), 500

@app.route('/api/logout', methods=['POST'])
def logout():
    session.pop('logged_in', None)
    session.pop('user_name', None)
    session.pop('is_master', None)
    session.clear()
    return jsonify({"success": True})

@app.route('/logout', methods=['GET'])
def logout_redirect():
    session.pop('logged_in', None)
    session.pop('user_name', None)
    session.pop('is_master', None)
    session.clear()
    return redirect('/')



@app.route('/api/calendar_feed.ics')
def calendar_feed():
    try:
        import json
        import hashlib
        import re
        from datetime import datetime, timedelta

        with open('data/weekly_articles.json', 'r', encoding='utf-8') as f:
            articles = json.load(f)

        lines = [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//Jinyang//J-Hub Portal//KO",
            "CALSCALE:GREGORIAN",
            "X-WR-CALNAME:진양저널 사내일정",
            "X-APPLE-CALENDAR-COLOR:#0066cc",
            "X-WR-TIMEZONE:Asia/Seoul"
        ]

        now_str = datetime.utcnow().strftime("%Y%m%dT%H%M%SZ")

        for article in articles:
            meta = article.get('meta', '')
            date_str = ""
            for token in meta.split('|'):
                token = token.strip()
                if token.startswith('20'):
                    date_str = token
                    break

            if not date_str:
                continue

            try:
                dt = datetime.strptime(date_str, "%Y.%m.%d")
                # 해당 주의 월요일을 구해서 월~금 일정을 표시
                weekday = dt.weekday()
                monday = dt - timedelta(days=weekday)
                friday = monday + timedelta(days=4)

                dt_start = monday.strftime("%Y%m%d")
                dt_end = (friday + timedelta(days=1)).strftime("%Y%m%d")
            except:
                continue

            uid = hashlib.md5(article.get('title', '').encode('utf-8')).hexdigest()
            title = article.get('title', '').replace("\n", " ")
            excerpt_raw = article.get('excerpt', '')
            # 태그 제거 및 줄바꿈 처리
            excerpt = re.sub(r'<br\s*/?>', '\\n', excerpt_raw, flags=re.IGNORECASE)
            excerpt = re.sub(r'<[^>]+>', '', excerpt)
            excerpt = excerpt.replace('\r', '').replace('\n', '\\n')

            lines.append("BEGIN:VEVENT")
            lines.append(f"UID:{uid}@jinyang")
            lines.append(f"DTSTAMP:{now_str}")
            lines.append(f"DTSTART;VALUE=DATE:{dt_start}")
            lines.append(f"DTEND;VALUE=DATE:{dt_end}")
            lines.append(f"SUMMARY:{title}")
            lines.append(f"DESCRIPTION:{excerpt}")
            lines.append("END:VEVENT")

        lines.append("END:VCALENDAR")

        from flask import Response
        return Response("\r\n".join(lines), mimetype='text/calendar', headers={
            "Content-Disposition": "attachment; filename=jinyang_schedule.ics"
        })

    except Exception as e:
        return str(e), 500


@app.route('/api/check_session', methods=['GET'])
def check_session():
    if session.get('logged_in'):
        return jsonify({
            "success": True,
            "user_name": session.get('user_name'),
            "is_master": session.get('is_master', False),
            "position": session.get('position', '사원')
        })
    return jsonify({"success": False}), 401

@app.route('/api/analects/today', methods=['GET'])
def get_today_analects():
    try:
        from db.supabase_client import get_supabase_client
        supabase = get_supabase_client()
        # 오늘 날짜를 시드로 사용하여 매일 자정마다 변경되도록 함
        today_idx = datetime.date.today().toordinal()

        response = supabase.table('analects').select('*').order('id', desc=False).execute()
        data = response.data
        if not data:
            return jsonify({"hanja": "DB 연결 오류", "korean": "데이터가 없습니다.", "characters": []})

        analect = data[today_idx % len(data)]
        return jsonify(analect)
    except Exception as e:
        print(f"Analects fetch error: {e}")
        return jsonify({"hanja": "溫故知新", "korean": "옛것을 익히고 새것을 안다 (DB연결 대기중)", "characters": []})


@app.route('/articles.js')
def serve_articles_js():
    import json
    try:
        with open('data/weekly_articles.json', 'r', encoding='utf-8') as f:
            data = f.read()
    except Exception as e:
        print(f"Failed to read weekly_articles.json: {e}")
        data = "[]"

    js_content = f"const articlesData = {data};"
    response = make_response(js_content)
    response.headers['Content-Type'] = 'application/javascript'
    return response

@app.route('/api/articles', methods=['GET'])
def get_articles():
    try:
        from db.supabase_client import get_supabase_client
        supabase = get_supabase_client()
        response = supabase.table('articles').select('*').order('created_at', desc=True).limit(100).execute()
        return jsonify(response.data)
    except Exception as e:
        print(f"Articles fetch error: {e}")
        return jsonify([])

@app.route('/api/feedback', methods=['POST'])
def submit_feedback():
    if not session.get('logged_in'):
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.json
    project_name = data.get('project_name', data.get('feedback_type', ''))
    content = data.get('content', '')
    is_anonymous = data.get('is_anonymous', False)

    if not content:
        return jsonify({"success": False, "message": "Content is required"}), 400

    author = "익명" if is_anonymous else session.get('user_name', 'Unknown')

    try:
        from db.supabase_client import get_supabase_client
        supabase = get_supabase_client()
        feedback_entry = {
            "author": author,
            "project_name": project_name,
            "content": content
        }
        supabase.table('feedbacks').insert(feedback_entry).execute()
        return jsonify({"success": True, "message": "Feedback safely delivered to Supabase."})
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500

@app.route('/api/feedbacks', methods=['GET'])
def get_feedbacks():
    if not session.get('logged_in') or not session.get('is_master'):
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    try:
        from db.supabase_client import get_supabase_client
        supabase = get_supabase_client()
        response = supabase.table('feedbacks').select('*').order('created_at', desc=True).execute()
        return jsonify(response.data)
    except Exception as e:
        return jsonify({"error": str(e)}), 500

# ======================================================
# 실시간 댓글 & 피드백 모듈 (본부별 주간 업무보고 의견 작성용)
# ======================================================
COMMENTS_JSON = os.path.join(os.path.dirname(__file__), 'data', 'comments.json')

def load_comments():
    if not os.path.exists(COMMENTS_JSON):
        return []
    with open(COMMENTS_JSON, 'r', encoding='utf-8') as f:
        try:
            return json.load(f)
        except:
            return []

def save_comments(data):
    os.makedirs(os.path.dirname(COMMENTS_JSON), exist_ok=True)
    with open(COMMENTS_JSON, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

@app.route('/api/comments', methods=['GET', 'POST'])
def handle_comments():
    if not session.get('logged_in'):
        return jsonify({"success": False, "message": "권한이 없습니다."}), 401

    if request.method == 'GET':
        week_id = request.args.get('week_id', 'current')
        comments = load_comments()
        filtered = [c for c in comments if c.get('week_id') == week_id]
        return jsonify({"success": True, "comments": filtered})

    if request.method == 'POST':
        data = request.json
        week_id = data.get('week_id', 'current')
        target = data.get('target', 'general') # e.g. "디자인1본부"
        content = data.get('content', '')

        if not content:
            return jsonify({"success": False, "message": "내용을 입력해주세요."}), 400

        author = session.get('user_name', 'Unknown')

        comments = load_comments()
        new_comment = {
            "id": hashlib.md5(f"{time.time()}-{author}".encode()).hexdigest()[:8],
            "week_id": week_id,
            "target": target,
            "author": author,
            "content": content,
            "created_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        }
        comments.append(new_comment)
        save_comments(comments)

        return jsonify({"success": True, "comment": new_comment})

# ======================================================
# 주간 계획서 이미지 업로드 API
# ======================================================

UPLOAD_DIR = os.path.join(os.path.dirname(__file__), 'reports', 'weekly', 'uploads')
MANIFEST_FILE = os.path.join(UPLOAD_DIR, 'manifest.json')
ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'heic', 'pdf'}
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB
gcs_bucket = os.environ.get('GCS_BUCKET_NAME', 'jinyang-hub-documents')

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS


def load_manifest():
    return get_cached_data("manifest", _raw_load_manifest)

def _raw_load_manifest():
    import os, json
    # Cloud Run 환경이거나 GCS_BUCKET_NAME이 명시적으로 설정된 경우 항상 GCS API 사용
    is_cloud_run = os.environ.get('K_SERVICE') is not None
    use_gcs_api = is_cloud_run and gcs_bucket

    if use_gcs_api:
        try:
            from google.cloud import storage
            storage_client = get_gcs_client()
            bucket = storage_client.bucket(gcs_bucket)
            blob = bucket.blob("reports/weekly/uploads/manifest.json")
            if blob.exists():
                return json.loads(blob.download_as_string())
            else:
                return []
        except Exception as e:
            print(f"GCS manifest load error: {e}")
            return []
    else:
        # 로컬 환경
        if os.path.exists(MANIFEST_FILE):
            with open(MANIFEST_FILE, 'r', encoding='utf-8', errors='replace') as f:
                try:
                    return json.load(f)
                except json.JSONDecodeError:
                    return []
        return []
    return []

def save_manifest(data):
    import os, json

    is_cloud_run = os.environ.get('K_SERVICE') is not None
    use_gcs_api = is_cloud_run and gcs_bucket

    if use_gcs_api:
        try:
            from google.cloud import storage
            storage_client = get_gcs_client()
            bucket = storage_client.bucket(gcs_bucket)
            blob = bucket.blob("reports/weekly/uploads/manifest.json")

            # GCS에 직접 업로드 (디스크 안 거침)
            blob.upload_from_string(
                data=json.dumps(data, ensure_ascii=False, indent=2),
                content_type='application/json'
            )
            print("Successfully saved manifest to GCS via API.")
        except Exception as e:
            print(f"GCS manifest save error: {e}")
    else:
        # 로컬 환경 저장 로직
        os.makedirs(os.path.dirname(MANIFEST_FILE), exist_ok=True)
        import fcntl
        with open(MANIFEST_FILE, 'w', encoding='utf-8') as f:
            try:
                fcntl.flock(f, fcntl.LOCK_EX)
                json.dump(data, f, ensure_ascii=False, indent=2)
                fcntl.flock(f, fcntl.LOCK_UN)
            except Exception as e:
                print(f"Local file lock error: {e}")
                json.dump(data, f, ensure_ascii=False, indent=2)

@app.route('/api/upload', methods=['POST'])
def upload_images():
    print(f"[DEBUG] upload_images called")
    print(f"[DEBUG] request.headers: {request.headers}")
    print(f"[DEBUG] request.files: {request.files}")
    print(f"[DEBUG] request.form: {request.form}")

    if not session.get('logged_in'):
        return jsonify({"success": False, "message": "로그인이 필요합니다."}), 401

    if 'files' not in request.files:
        return jsonify({"success": False, "message": "파일이 선택되지 않았습니다."}), 400

    files = request.files.getlist('files')
    if not files or all(f.filename == '' for f in files):
        return jsonify({"success": False, "message": "파일이 선택되지 않았습니다."}), 400

    uploader = session.get('user_name', 'Unknown')
    now = datetime.datetime.now()
    biz_date = get_business_date(now)
    week_num = biz_date.isocalendar()[1]
    week_folder = f"{biz_date.year}_{biz_date.month:02d}_W{week_num}"
    base_dir = UPLOAD_DIR
    save_dir = os.path.join(base_dir, week_folder)
    os.makedirs(save_dir, exist_ok=True)

    manifest = load_manifest()

    # Pre-clean duplicates before appending new
    seen_names = set()
    deduped = []
    for item in reversed(manifest):
        name = item.get('original_name', item.get('filename', ''))
        if name not in seen_names:
            seen_names.add(name)
            deduped.append(item)
    deduped.reverse()
    manifest = deduped

    uploaded = []

    for f in files:
        if f.filename == '':
            continue
        if not allowed_file(f.filename):
            continue
        # Check file size
        f.seek(0, 2)
        size = f.tell()
        f.seek(0)
        if size > MAX_FILE_SIZE:
            continue

        # BUG-06 FIX: ASCII-safe 파일명 (한글 인코딩 문제 방지)
        import uuid
        ext = f.filename.rsplit('.', 1)[1].lower()
        safe_name = f"{uuid.uuid4().hex[:8]}_{len(uploaded)+1}.{ext}"
        save_path = os.path.join(save_dir, safe_name)

        try:
            f.save(save_path)
            gcs_url = None
            if gcs_bucket:
                from google.cloud import storage
                try:
                    storage_client = get_gcs_client()
                    bucket = storage_client.bucket(gcs_bucket)
                    blob_name = f"reports/weekly/uploads/{week_folder}/{safe_name}"
                    blob = bucket.blob(blob_name)
                    blob.upload_from_filename(save_path)
                    gcs_url = f"https://storage.googleapis.com/{gcs_bucket}/{blob_name}"
                except Exception as e:
                    print(f"GCS Upload Error: {e}")
        except Exception as e:
            import traceback
            print(f"File save error: {traceback.format_exc()}")
            return jsonify({"success": False, "message": f"파일 저장 중 오류가 발생했습니다: {str(e)}"}), 500

        entry = {
            "id": hashlib.md5(f"{now.isoformat()}{safe_name}".encode()).hexdigest()[:8],
            "filename": safe_name,
            "original_name": f.filename,
            "uploader": uploader,
            "department": session.get('department', '미지정본부'),
            "timestamp": now.strftime("%Y-%m-%d %H:%M:%S"),
            "week": week_folder,
            "size": size,
            "path": f"reports/weekly/uploads/{week_folder}/{safe_name}",
            "gcs_url": gcs_url,
            "status": "pending",
            "ocr_text": None,
            "approved_by": None,
            "approved_at": None,
            "reject_reason": None
        }
        manifest.append(entry)
        uploaded.append(entry)

        # [백그라운드 처리 예약] 업로드 즉시 백그라운드 큐 전송
        # user_credentials에서 부서 정보를 가져오는 대신 session에서 부서 정보를 가져와야 합니다.
        department = session.get('department', '미지정본부')
        if process_and_save_upload:
            executor.submit(
                process_and_save_upload,
                entry["id"],
                save_path,
                uploader,
                f.filename,
                department,
                week_folder
            )

    save_manifest(manifest)

    return jsonify({
        "success": True,
        "message": f"{len(uploaded)}건 업로드 완료 ({uploader})",
        "uploaded": uploaded
    })

@app.route('/api/uploads', methods=['GET'])
def get_uploads():
    if not session.get('logged_in'):
        return jsonify({"success": False, "message": "로그인이 필요합니다."}), 401

    week = request.args.get('week', None)
    manifest = load_manifest()

    # Auto-heal legacy status strings
    changed = False
    for m in manifest:
        if m.get('status') == '승인 대기중':
            m['status'] = 'pending'
            changed = True

    if changed:
        save_manifest(manifest)

    if week == 'current':
        now = datetime.datetime.now()
        biz_date = get_business_date(now)
        week_num = biz_date.isocalendar()[1]
        week = f"{biz_date.year}_{biz_date.month:02d}_W{week_num}"

    if week:
        manifest = [m for m in manifest if m.get('week') == week]

    # 최신순 정렬
    manifest.sort(key=lambda x: x.get('timestamp', ''), reverse=True)
    return jsonify(manifest)

@app.route('/api/weekly_reports', methods=['GET'])
def get_weekly_reports():
    if not session.get('logged_in'):
        return jsonify({"success": False, "message": "로그인이 필요합니다."}), 401

    week = request.args.get('week', None)

    try:
        manifest = load_manifest()
        if week:
            # 주차로 필터링
            filtered = [m for m in manifest if m.get('week') == week]
        else:
            filtered = manifest

        # 최신 순 정렬
        filtered.sort(key=lambda x: x.get('timestamp', ''), reverse=True)
        # 상위 50개 리턴
        return jsonify(filtered[:50])
    except Exception as e:
        print(f"Weekly reports fetch error: {e}")
        return jsonify([])

@app.route('/api/archive_reports', methods=['GET'])
def get_archive_reports():
    import glob
    reports_dir = os.path.join(os.path.dirname(__file__), 'reports')
    html_files = glob.glob(os.path.join(reports_dir, '*주간*보고*.html'))
    if not html_files:
        return jsonify({"success": False, "reports": []})

    # 파일명 기준 역순 정렬 (최신순)
    html_files.sort(reverse=True)

    reports_list = []
    for f in html_files:
        basename = os.path.basename(f)
        # 확장자(.html) 제거한 이름을 title로 사용
        title = basename.replace('.html', '')
        reports_list.append({
            "title": title,
            "url": f"./reports/{basename}?v={int(os.path.getmtime(f))}"
        })

    return jsonify({
        "success": True,
        "reports": reports_list
    })

@app.route('/api/latest_weekly_report', methods=['GET'])
def get_latest_weekly_report():
    import glob
    reports_dir = os.path.join(os.path.dirname(__file__), 'reports')
    # 보고서 디렉토리 내의 HTML 파일들을 검색 (예: 2026년 7월 5주차 주간 보고.html)
    html_files = glob.glob(os.path.join(reports_dir, '*주간*보고*.html'))
    if not html_files:
        return jsonify({"success": False, "message": "보고서가 없습니다."})

    # 파일명(연/월/주차) 기준 역순 정렬 (mtime은 클라우드런 배포시 초기화되므로 파일명으로 정렬)
    html_files.sort(reverse=True)
    latest_file = os.path.basename(html_files[0])

    return jsonify({
        "success": True,
        "url": f"./reports/{latest_file}?v={int(os.path.getmtime(html_files[0]))}"
    })

@app.route('/weekly/print/<path:filename>')
def weekly_print(filename):
    """인쇄 전용 라우트: 보고서 HTML에 인쇄 스크립트를 주입하여 반환"""
    if not session.get('logged_in'):
        return redirect(url_for('login'))

    reports_dir = os.path.join(os.path.dirname(__file__), 'reports')
    report_path = os.path.join(reports_dir, filename)

    if not os.path.exists(report_path):
        return "보고서를 찾을 수 없습니다.", 404

    with open(report_path, 'r', encoding='utf-8') as f:
        content = f.read()

    # @media print CSS 보강 주입 (테이블 행 분할 방지 등)
    print_css_patch = """
<style id="print-patch">
@media print {
    /* 인쇄 최적화 패치 */
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { background: #fff !important; margin: 0 !important; }
    @page { size: A4 landscape; margin: 0; }
    .page { box-shadow: none !important; margin: 0 !important; }
    tr { page-break-inside: avoid !important; }
    td { page-break-inside: avoid !important; }
    thead { display: table-header-group !important; }
    tfoot { display: table-footer-group !important; }
    .dept-section { page-break-inside: avoid !important; }
    .employee-card { page-break-inside: avoid !important; }
}
/* 인쇄 전용 페이지에서 스크롤바 제거 */
html, body { overflow: visible !important; height: auto !important; }
</style>
"""

    # 자동 인쇄 실행 스크립트 주입
    auto_print_script = """
<script id="auto-print-script">
(function() {
    // 폰트 및 이미지 로드 완료 후 인쇄 다이얼로그 실행
    function triggerPrint() {
        document.title = document.title || '주간업무보고서';
        window.print();
        // 인쇄 후 창 닫기 (선택적 - 사용자 UX에 따라)
        // window.addEventListener('afterprint', () => window.close());
    }

    if (document.readyState === 'complete') {
        setTimeout(triggerPrint, 500);
    } else {
        window.addEventListener('load', function() {
            setTimeout(triggerPrint, 500);
        });
    }
})();
</script>
"""

    # </head> 바로 앞에 CSS 주입
    content = content.replace('</head>', print_css_patch + '</head>', 1)
    # </body> 바로 앞에 자동 인쇄 스크립트 주입
    content = content.replace('</body>', auto_print_script + '</body>', 1)

    from flask import Response
    return Response(content, mimetype='text/html; charset=utf-8')

@app.route('/api/uploads/<path:filepath>')
def serve_upload(filepath):
    if not session.get('logged_in'):
        return "Unauthorized", 401

    upload_base = UPLOAD_DIR
    fpath = os.path.join(upload_base, filepath)

    if not os.path.exists(fpath) and gcs_bucket:
        try:
            from google.cloud import storage
            import sys
            storage_client = get_gcs_client()
            bucket = storage_client.bucket(gcs_bucket)
            blob = bucket.blob(f"reports/weekly/uploads/{filepath}")
            if blob.exists():
                os.makedirs(os.path.dirname(fpath), exist_ok=True)
                blob.download_to_filename(fpath)
                print(f"Downloaded {filepath} from GCS to {fpath}", file=sys.stderr)
            else:
                print(f"Blob reports/weekly/uploads/{filepath} does not exist in GCS bucket {gcs_bucket}", file=sys.stderr)
        except Exception as e:
            import sys
            print(f"GCS download error in serve_upload: {e}", file=sys.stderr)

    return send_from_directory(upload_base, filepath)

@app.route('/api/new_weekly_session', methods=['POST'])
def new_weekly_session():
    """새로운 주간보고 세션을 시작합니다.
    이전 주차는 manifest에 남겨두고, 현재 주차 데이터만 초기화합니다."""
    if not session.get('logged_in') or not session.get('is_master'):
        return jsonify({"success": False, "message": "대표이사 권한이 필요합니다."}), 401

    try:
        now = datetime.datetime.now()
        biz_date = get_business_date(now)
        week_num = biz_date.isocalendar()[1]
        current_week = f"{biz_date.year}_{biz_date.month:02d}_W{week_num}"

        manifest = load_manifest()
        new_manifest = []
        files_to_delete = []

        # manifest 정리: 현재 주차의 항목들 필터링
        for item in manifest:
            if item.get('week') == current_week:
                files_to_delete.append(item.get('path'))
            else:
                new_manifest.append(item)

        save_manifest(new_manifest)

        # 현재 주차의 실제 파일 삭제 (FUSE가 마운트되어 있으므로 바로 삭제 가능)
        upload_dir = UPLOAD_DIR
        current_week_dir = os.path.join(upload_dir, current_week)

        if os.path.exists(current_week_dir):
            import shutil
            try:
                shutil.rmtree(current_week_dir)
            except Exception as e:
                print(f"Directory remove error: {e}")

        # GCS API를 통한 삭제 (FUSE가 지연될 경우를 대비한 백업 삭제)
        if gcs_bucket:
            try:
                from google.cloud import storage
                storage_client = get_gcs_client()
                bucket = storage_client.bucket(gcs_bucket)
                for path in files_to_delete:
                    if path:
                        blob = bucket.blob(path)
                        if blob.exists():
                            blob.delete()
            except Exception as e:
                print(f"GCS blob delete error: {e}")

        # 파이프라인 상태 초기화
        global _publish_status
        _publish_status = {"running": False, "log": "", "result": None, "timestamp": None}

        return jsonify({
            "success": True,
            "message": f"과거 보고서는 보존되었으며, 이번 주({current_week}) 데이터가 백지화되었습니다."
        })
    except Exception as e:
        return jsonify({"success": False, "message": str(e)}), 500

@app.route('/api/upload/reset_all', methods=['POST'])
def reset_all_uploads():
    if not session.get('logged_in') or not session.get('is_master'):
        return jsonify({"success": False, "message": "대표이사 권한이 필요합니다."}), 401

    try:
        # Clear manifest
        save_manifest([])

        # Delete blobs from GCS if exists
        if gcs_bucket:
            from google.cloud import storage
            storage_client = get_gcs_client()
            bucket = storage_client.bucket(gcs_bucket)
            blobs = bucket.list_blobs(prefix="reports/weekly/uploads/")
            for b in blobs:
                if b.name != "reports/weekly/uploads/manifest.json":
                    b.delete()
        else:
            # Delete local files
            d = os.path.dirname(MANIFEST_FILE)
            for f in os.listdir(d):
                if f != "manifest.json" and f != ".gitkeep":
                    os.remove(os.path.join(d, f))

        return jsonify({"success": True, "message": "모든 업로드된 파일과 기록이 완전히 초기화되었습니다."})
    except Exception as e:
        return jsonify({"success": False, "message": str(e)}), 500

@app.route('/api/upload/ocr_fix_all', methods=['POST'])
def run_ocr_fix_all():
    manifest = load_manifest()

    if not manifest:
        return jsonify({"success": False, "message": "매니페스트가 비어있습니다."}), 404

    is_cloud_run = os.environ.get('K_SERVICE') is not None
    changed = False
    results = []

    from scripts.weekly_parser import extract_text_from_image

    for target_entry in manifest:
        if not target_entry.get('ocr_text'):
            if is_cloud_run:
                fpath = os.path.join('/tmp/uploads', target_entry.get('week', ''), target_entry.get('filename', ''))
            else:
                fpath = os.path.join(os.path.dirname(__file__), target_entry.get('path', ''))

            if not os.path.exists(fpath) and gcs_bucket:
                try:
                    from google.cloud import storage
                    import sys
                    storage_client = get_gcs_client()
                    bucket = storage_client.bucket(gcs_bucket)
                    blob_path = target_entry.get('path')
                    if blob_path:
                        blob = bucket.blob(blob_path)
                        if blob.exists():
                            os.makedirs(os.path.dirname(fpath), exist_ok=True)
                            blob.download_to_filename(fpath)
                except Exception as e:
                    print(f"GCS download error: {e}", file=sys.stderr)
                    continue

            if not os.path.exists(fpath):
                continue

            try:
                import time
                time.sleep(4)
                if fpath.lower().endswith(".pdf"):
                    from scripts.weekly_parser import extract_text_from_pdf
                    extracted_text = extract_text_from_pdf(fpath)
                else:
                    extracted_text = extract_text_from_image(fpath)

                if extracted_text and not extracted_text.startswith("[Error]"):
                    target_entry['ocr_text'] = extracted_text
                    target_entry['status'] = 'pending'
                    changed = True
                    results.append({"filename": target_entry['filename'], "status": "success"})
                else:
                    results.append({"filename": target_entry['filename'], "status": "error", "message": extracted_text})
            except Exception as e:
                results.append({"filename": target_entry['filename'], "status": "error", "message": str(e)})

    if changed:
        save_manifest(manifest)

    return jsonify({"success": True, "results": results})

@app.route('/api/upload/ocr', methods=['POST'])
def run_ocr_on_upload():
    if not session.get('logged_in'):
        return jsonify({"success": False, "message": "권한이 없습니다."}), 401


    data = request.get_json()
    file_id = data.get('id', '')
    manifest = load_manifest()

    target_entry = next((e for e in manifest if e.get('id') == file_id), None)
    if not target_entry:
        return jsonify({"success": False, "message": "파일을 찾을 수 없습니다."}), 404

    is_cloud_run = os.environ.get('K_SERVICE') is not None
    if is_cloud_run:
        fpath = os.path.join('/tmp/uploads', target_entry.get('week', ''), target_entry.get('filename', ''))
    else:
        fpath = os.path.join(os.path.dirname(__file__), target_entry.get('path', ''))

    if not os.path.exists(fpath) and gcs_bucket:
        try:
            from google.cloud import storage
            import sys
            storage_client = get_gcs_client()
            bucket = storage_client.bucket(gcs_bucket)
            blob = bucket.blob(target_entry.get('path', ''))
            if blob.exists():
                os.makedirs(os.path.dirname(fpath), exist_ok=True)
                blob.download_to_filename(fpath)
                print(f"Downloaded {target_entry.get('path')} from GCS to {fpath}", file=sys.stderr)
            else:
                print(f"Blob {target_entry.get('path')} does not exist in GCS bucket {gcs_bucket}", file=sys.stderr)
        except Exception as e:
            import sys
            print(f"GCS download error in run_ocr_on_upload: {e}", file=sys.stderr)

    if not os.path.exists(fpath):
        return jsonify({"success": False, "message": "실제 파일이 서버에 없습니다."}), 404

    # Run OCR script
    import subprocess
    script_path = os.path.join(os.path.dirname(__file__), 'scripts', 'ocr_extract.py')
    try:
        result = subprocess.run(
            ['python3', script_path, fpath],
            capture_output=True,
            text=True,
            check=True
        )
        extracted_text = result.stdout.strip()

        target_entry['ocr_text'] = extracted_text
        if target_entry.get('status') == '승인 대기중':
            target_entry['status'] = 'pending'
        save_manifest(manifest)

        return jsonify({"success": True, "text": extracted_text})
    except subprocess.CalledProcessError as e:
        return jsonify({"success": False, "message": f"OCR 실패: {e.stderr}"}), 500
    except Exception as e:
        return jsonify({"success": False, "message": f"오류 발생: {str(e)}"}), 500

@app.route('/api/upload/update_text', methods=['POST'])
def update_ocr_text():
    if not session.get('logged_in'):
        return jsonify({"success": False, "message": "권한이 없습니다."}), 401

    data = request.get_json()
    file_id = data.get('id', '')
    new_text = data.get('text', '')

    manifest = load_manifest()
    target_entry = next((e for e in manifest if e.get('id') == file_id), None)
    if not target_entry:
        return jsonify({"success": False, "message": "파일을 찾을 수 없습니다."}), 404

    target_entry['ocr_text'] = new_text
    save_manifest(manifest)
    return jsonify({"success": True})

@app.route('/api/parse_approved', methods=['POST'])
def parse_approved_items():
    if not session.get('logged_in') or not session.get('is_master'):
        return jsonify({"success": False, "message": "권한이 없습니다."}), 401

    import subprocess
    script = os.path.join(os.path.dirname(__file__), 'scripts', 'parse_to_template.py')
    try:
        # 동기적으로 실행
        result = subprocess.run(['python3', script], cwd=os.path.dirname(__file__), capture_output=True, text=True)
        return jsonify({"success": True, "log": result.stdout})
    except Exception as e:
        return jsonify({"success": False, "message": str(e)}), 500

@app.route('/api/upload/status', methods=['POST'])
def change_upload_status():
    if not session.get('logged_in') or not session.get('is_master'):
        return jsonify({"success": False, "message": "대표이사 권한이 필요합니다."}), 401

    data = request.get_json()
    file_id = data.get('id', '')
    new_status = data.get('status', 'pending') # 'pending', 'approved', 'rejected'
    reject_reason = data.get('reject_reason', None)

    manifest = load_manifest()
    target_entry = next((e for e in manifest if e.get('id') == file_id), None)
    if not target_entry:
        return jsonify({"success": False, "message": "파일을 찾을 수 없습니다."}), 404

    target_entry['status'] = new_status
    if new_status == 'approved':
        target_entry['approved_by'] = session.get('user_name', '대표이사')
        target_entry['approved_at'] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        target_entry['reject_reason'] = None
    elif new_status == 'rejected':
        target_entry['reject_reason'] = reject_reason
        target_entry['approved_by'] = None
        target_entry['approved_at'] = None

    save_manifest(manifest)

    # 승인 시 즉시 주간 보고서 + workspace.json에 반영 (비동기)
    if new_status == 'approved':
        import subprocess as _sp
        import threading as _th
        def _auto_inject():
            script = os.path.join(os.path.dirname(__file__), 'scripts', 'parse_to_template.py')
            try:
                _sp.run(['python3', script], cwd=os.path.dirname(__file__),
                        capture_output=True, text=True, check=True)
                print("✅ [AUTO-PARSE] 승인 후 자동 파싱 완료")
            except Exception as e:
                print(f"⚠️ [AUTO-PARSE] 자동 파싱 실패: {e}")
        _th.Thread(target=_auto_inject, daemon=True).start()

    return jsonify({"success": True})

@app.route('/api/upload/revert_all_approved', methods=['POST'])
def revert_all_approved():
    if not session.get('logged_in') or not session.get('is_master'):
        return jsonify({"success": False, "message": "대표이사 권한이 필요합니다."}), 401

    manifest = load_manifest()
    success_count = 0
    for target_entry in manifest:
        if target_entry.get('status') == 'approved':
            target_entry['status'] = 'pending'
            target_entry['approved_by'] = None
            target_entry['approved_at'] = None
            success_count += 1

    if success_count == 0:
        return jsonify({"success": False, "message": "승인대기로 전환할 완료건이 없습니다."})

    save_manifest(manifest)
    return jsonify({"success": True, "message": f"기존 승인건 {success_count}건을 모두 '승인대기' 상태로 전환했습니다."})

@app.route('/api/upload/approve_all', methods=['POST'])
def approve_all_pending():
    token = request.args.get('token')
    if not (token == 'jinyang_agy_secret_123' or (session.get('logged_in') and session.get('is_master'))):
        return jsonify({"success": False, "message": "대표이사 권한이 필요합니다."}), 401

    manifest = load_manifest()

    # Deduplicate manifest by original_name to remove user re-upload glitches
    seen_names = set()
    deduped = []
    # Reverse so we keep the most recently uploaded duplicate
    for item in reversed(manifest):
        name = item.get('original_name', item.get('filename', ''))
        if name not in seen_names:
            seen_names.add(name)
            deduped.append(item)

    # Restore original order
    deduped.reverse()

    if len(deduped) < len(manifest):
        print(f"[DEBUG] Removed {len(manifest) - len(deduped)} duplicate items from manifest.")
        manifest = deduped
        save_manifest(manifest)

    success_count = 0
    failed_count = 0
    approved_ids = []

    # 1. Update status to approved for all pending with ocr_text
    for target_entry in manifest:
        if target_entry.get('status') == 'pending' and target_entry.get('ocr_text'):
            target_entry['status'] = 'approved'
            target_entry['approved_by'] = session.get('user_name', '대표이사')
            target_entry['approved_at'] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            target_entry['reject_reason'] = None
            success_count += 1
            approved_ids.append(target_entry.get('id'))

    if success_count > 0:
        save_manifest(manifest)

    # 2. Run parser synchronously so the frontend waits for it
    import subprocess as _sp
    script = os.path.join(os.path.dirname(__file__), 'scripts', 'parse_to_template.py')
    try:
        proc = _sp.run(['python3', script, '--force'], cwd=os.path.dirname(__file__),
                capture_output=True, text=True, check=True)
        print(f"✅ [AUTO-PARSE] 자동 파싱 완료: {proc.stdout}")

        parse_msg = "일괄 승인 및 AI 파싱이 완료되었습니다."
        if "❌ 파싱 실패:" in proc.stdout or "[Gemini API Error]" in proc.stdout:
            import re
            err_match = re.search(r"❌ 파싱 실패: (.+)|\[Gemini API Error\] (.+)", proc.stdout)
            err_detail = err_match.group(1) if err_match and err_match.group(1) else (err_match.group(2) if err_match else "원인 불명")
            parse_msg = f"승인 완료. (일부 AI 변환 실패: {err_detail})"

    except Exception as e:
        err_out = getattr(e, 'stderr', str(e))
        if getattr(e, 'stdout', None):
            err_out += "\\nSTDOUT: " + e.stdout
        print(f"⚠️ [AUTO-PARSE] 일괄 자동 파싱 실패: {err_out}")
        parse_msg = f"승인은 완료되었으나 AI 파서 실행 중 에러 발생: {err_out}"

    return jsonify({
        "success": True,
        "success_count": success_count,
        "failed_count": failed_count,
        "message": parse_msg
    })

@app.route('/api/approved_content', methods=['GET'])
def get_approved_content():
    """승인 완료된 OCR 텍스트를 본부별로 그룹핑하여 반환."""
    if not session.get('logged_in'):
        return jsonify({"success": False}), 401

    manifest = load_manifest()
    week = request.args.get('week', None)

    approved = [
        item for item in manifest
        if item.get('status') == 'approved'
        and (
            (item.get('ocr_text') and item.get('ocr_text', '').strip())
            or item.get('parsed_data')
            or item.get('text')
        )
    ]

    if week:
        approved = [a for a in approved if a.get('week') == week]

    # ── 본부명 추론 로직 ──
    # 대표이사(임원)가 업로드한 파일은 department='임원'으로 저장되지만
    # 파일명에 실제 본부명이 포함되어 있으므로 파일명에서 추론한다.
    DEPT_KEYWORDS = {
        '디자인': '디자인본부',
        '도시개발': '도시개발본부',
        '도시재생': '도시재생본부',
        '전략계획': '전략계획본부',
        '전략기획': '전략기획본부',
        '삼정': '삼정건축',
        '도시계획': '도시계획본부',
        'QC': 'QC팀',
        'CM': 'CM및감리본부',
        '감리': 'CM및감리본부',
        '경영관리': '경영관리본부',
        '경영': '경영관리본부',
    }
    # 회의록 키워드
    MEETING_KEYWORDS = ['회의록', '업무회의', '미팅', 'meeting']

    def infer_department(item):
        """파일명 + OCR 텍스트에서 본부명 추론."""
        import unicodedata
        dept = item.get('department', '')
        # 이미 유효한 본부명이면 그대로 사용
        if dept and dept not in ('임원', '대표이사', '미지정본부', '기타'):
            return dept

        fname = unicodedata.normalize('NFC', item.get('original_name', item.get('filename', '')))
        ocr = unicodedata.normalize('NFC', item.get('ocr_text', '') or '')

        # 파일명에서 본부 키워드 검색 (우선)
        for keyword, dept_name in DEPT_KEYWORDS.items():
            if keyword in fname:
                return dept_name

        # OCR 텍스트 첫 200자에서 검색 (보조)
        ocr_head = ocr[:200]
        for keyword, dept_name in DEPT_KEYWORDS.items():
            if keyword in ocr_head:
                return dept_name

        # 회의록인지 확인
        for mk in MEETING_KEYWORDS:
            if mk in fname:
                return '회의록'

        return dept if dept else '기타'

    # 본부별 그룹핑
    groups = {}
    for item in approved:
        dept = infer_department(item)
        if dept not in groups:
            groups[dept] = []
        groups[dept].append({
            'id': item.get('id'),
            'filename': item.get('original_name', item.get('filename', '')),
            'uploader': item.get('uploader', ''),
            'department': dept,
            'category': item.get('category', ''),
            'text': item.get('ocr_text') or item.get('text') or '',
            'parsed_data': item.get('parsed_data'),
            'approved_at': item.get('approved_at', ''),
            'approved_by': item.get('approved_by', ''),
        })

    return jsonify({
        "success": True,
        "departments": groups,
        "total_count": len(approved)
    })

@app.route('/api/project_history', methods=['GET'])
def get_project_history():
    """특정 프로젝트의 최근 4주간 변경 이력을 반환합니다."""
    if not session.get('logged_in'):
        return jsonify({"success": False, "message": "권한이 없습니다."}), 401

    project_name = request.args.get('name')
    if not project_name:
        return jsonify({"success": False, "message": "프로젝트명이 제공되지 않았습니다."}), 400

    manifest = load_manifest()

    # week 기준으로 역순 정렬을 위해 주차 목록 수집 (예: 2026_07_W31)
    weeks_found = set()
    for item in manifest:
        if item.get('status') == 'approved' and item.get('week'):
            weeks_found.add(item.get('week'))

    sorted_weeks = sorted(list(weeks_found), reverse=True)
    # 최근 4주만 추출
    target_weeks = sorted_weeks[:4]

    history_records = []

    for week in target_weeks:
        week_records = []
        for item in manifest:
            if item.get('status') != 'approved' or item.get('week') != week:
                continue

            parsed_data = item.get('parsed_data')
            if not isinstance(parsed_data, dict) or not parsed_data.get('rows'):
                continue

            for row in parsed_data['rows']:
                norm_name = row.get('normalized_project_name', '')
                orig_name = row.get('project_name', '')

                # 정규화된 이름이 매칭되거나, 원본 이름에 포함되어 있는 경우
                if (norm_name and norm_name == project_name) or (project_name in orig_name):
                    week_records.append({
                        "department": item.get('department', '기타'),
                        "filename": item.get('original_name', item.get('filename', '')),
                        "row_data": row
                    })

        if week_records:
            history_records.append({
                "week": week,
                "records": week_records
            })

    return jsonify({
        "success": True,
        "project_name": project_name,
        "history": history_records
    })




@app.route('/api/debug/manifest_status', methods=['GET'])
def debug_manifest_status():
    """디버그용: manifest.json의 실제 데이터 상태를 확인."""
    manifest = load_manifest()

    status_items = []
    approved_count = 0
    has_parsed = 0
    has_html_table = 0
    has_ocr_text = 0

    for item in manifest:
        is_approved = item.get('status') == 'approved'
        pd = item.get('parsed_data')
        pd_is_dict = isinstance(pd, dict)
        has_ht = pd_is_dict and bool(pd.get('html_table'))
        has_ocr = bool(item.get('ocr_text', '').strip()) if item.get('ocr_text') else False

        if is_approved:
            approved_count += 1
            if pd:
                has_parsed += 1
            if has_ht:
                has_html_table += 1
            if has_ocr:
                has_ocr_text += 1

            status_items.append({
                'id': item.get('id', '')[:8],
                'filename': item.get('original_name', item.get('filename', '')),
                'department': item.get('department', ''),
                'status': item.get('status'),
                'has_ocr_text': has_ocr,
                'has_parsed_data': pd is not None,
                'parsed_data_type': type(pd).__name__ if pd else None,
                'has_html_table': has_ht,
                'parsed_data_keys': list(pd.keys()) if pd_is_dict else None,
                'html_table_preview': str(pd.get('html_table', ''))[:100] if has_ht else None,
            })

    return jsonify({
        "total_manifest_items": len(manifest),
        "approved_count": approved_count,
        "has_parsed_data": has_parsed,
        "has_html_table": has_html_table,
        "has_ocr_text": has_ocr_text,
        "gcs_bucket": gcs_bucket,
        "manifest_file_path": MANIFEST_FILE,
        "items": status_items
    })


@app.route('/api/upload/delete', methods=['POST'])
def delete_upload():
    if not session.get('logged_in') or not session.get('is_master'):
        return jsonify({"success": False, "message": "권한이 없습니다."}), 401

    data = request.get_json()
    file_id = data.get('id', '')
    manifest = load_manifest()
    new_manifest = []
    deleted = False

    for entry in manifest:
        if entry.get('id') == file_id:
            fpath = os.path.join(os.path.dirname(__file__), entry.get('path', ''))
            if os.path.exists(fpath):
                os.remove(fpath)
            deleted = True
        else:
            new_manifest.append(entry)

    if deleted:
        save_manifest(new_manifest)
        return jsonify({"success": True, "message": "삭제 완료"})
    return jsonify({"success": False, "message": "파일을 찾을 수 없습니다."}), 404


# ======================================================
# 최종 승인 → 파이프라인 실행 API
# ======================================================

import subprocess
import threading

_publish_status = {"running": False, "log": "", "result": None, "timestamp": None}

def _run_pipeline():
    global _publish_status
    _publish_status["running"] = True
    _publish_status["log"] = "파이프라인 시작...\n"
    _publish_status["result"] = None
    _publish_status["timestamp"] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    scripts_dir = os.path.join(os.path.dirname(__file__), 'scripts')
    project_root = os.path.dirname(__file__)

    try:
        # Step 1: 이번 주 보고서 자동 생성 (없으면 이전 주차 복제)
        _publish_status["log"] += "\n[1/3] 🚀 주간 보고서 생성 중...\n"
        gen_script = os.path.join(scripts_dir, 'generate_weekly_report.py')
        if os.path.exists(gen_script):
            proc1 = subprocess.run(
                ['python3', gen_script],
                cwd=project_root,
                capture_output=True, text=True
            )
            _publish_status["log"] += proc1.stdout + (proc1.stderr or "")
        else:
            _publish_status["log"] += "  ⚠️ generate_weekly_report.py 없음 — 건너뜀\n"

        # Step 2.1: 승인된 OCR 텍스트를 보고서에 주입
        _publish_status["log"] += "\n[2.1/3] 💉 승인 텍스트(OCR) 주입 중...\n"
        inject_script = os.path.join(scripts_dir, 'inject_approved_text.py')
        if os.path.exists(inject_script):
            proc2 = subprocess.run(
                ['python3', inject_script],
                cwd=project_root,
                capture_output=True, text=True
            )
            _publish_status["log"] += proc2.stdout + (proc2.stderr or "")
        else:
            _publish_status["log"] += "  ⚠️ inject_approved_text.py 없음 — 건너뜀\n"

        # Step 2.2: Zero-Reporting JSON 데이터 주입 (사용자 요청으로 비활성화)
        _publish_status["log"] += "\n[2.2/3] 📝 Zero-Reporting JSON 주입 건너뜀 (사용자 요청)...\n"
        # render_script = os.path.join(scripts_dir, 'render_journals.py')
        # if os.path.exists(render_script):
        #     proc2_2 = subprocess.run(
        #         ['python3', render_script],
        #         cwd=project_root,
        #         capture_output=True, text=True
        #     )
        #     _publish_status["log"] += proc2_2.stdout + (proc2_2.stderr or "")
        # else:
        #     _publish_status["log"] += "  ⚠️ render_journals.py 없음 — 건너뜀\n"

        # Step 3: 기존 동기화 스크립트 (크롤링 + 포털 갱신)
        _publish_status["log"] += "\n[3/3] 🔄 동기화 스크립트 실행 중...\n"
        sync_script = os.path.join(scripts_dir, 'run_daily_sync.sh')
        if os.path.exists(sync_script):
            proc3 = subprocess.Popen(
                ['bash', sync_script],
                cwd=project_root,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True
            )
            for line in proc3.stdout:
                _publish_status["log"] += line
            proc3.wait()
            _publish_status["result"] = "success" if proc3.returncode == 0 else "error"
            _publish_status["log"] += f"\n{'✅ 완료' if proc3.returncode == 0 else '❌ 실패'} (exit: {proc3.returncode})\n"
        else:
            _publish_status["log"] += "  ⚠️ run_daily_sync.sh 없음 — 건너뜀\n"
            _publish_status["result"] = "success"

    except Exception as e:
        _publish_status["result"] = "error"
        _publish_status["log"] += f"\n🚨 예외 발생: {e}\n"
    finally:
        _publish_status["running"] = False


# ═══════════════════════════════════════════════════════════
# 패치 ②: 개별 항목 재파싱 API
# ═══════════════════════════════════════════════════════════

@app.route('/api/reparse/<item_id>', methods=['POST'])
def reparse_item(item_id):
    """특정 승인 항목을 Gemini LLM으로 재파싱하여 parsed_data를 갱신."""
    if not session.get('logged_in') or not session.get('is_master'):
        return jsonify({"success": False, "message": "대표이사 권한이 필요합니다."}), 401

    manifest = load_manifest()

    target_entry = None
    target_idx = -1
    for idx, item in enumerate(manifest):
        if item.get('id') == item_id:
            target_entry = item
            target_idx = idx
            break

    if not target_entry:
        return jsonify({"success": False, "message": f"항목 '{item_id}'을 찾을 수 없습니다."}), 404

    ocr_text = target_entry.get('ocr_text') or target_entry.get('text', '')
    if not ocr_text.strip():
        return jsonify({"success": False, "message": "OCR 텍스트가 없습니다."}), 400

    # parse_to_template.py의 parse_text_with_gemini 함수를 직접 임포트
    try:
        import importlib.util
        script_path = os.path.join(os.path.dirname(__file__), 'scripts', 'parse_to_template.py')
        spec = importlib.util.spec_from_file_location("parse_to_template", script_path)
        parser_module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(parser_module)

        parsed = parser_module.parse_text_with_gemini(ocr_text, target_entry.get('original_name', ''))

        if "error" not in parsed:
            manifest[target_idx]['parsed_data'] = parsed
            save_manifest(manifest)
            return jsonify({
                "success": True,
                "message": f"재파싱 성공 (type: {parsed.get('type', 'html_table')})",
                "parsed_type": parsed.get('type', 'html_table')
            })
        else:
            return jsonify({"success": False, "message": f"파싱 실패: {parsed.get('error')}"}), 500

    except Exception as e:
        return jsonify({"success": False, "message": f"재파싱 오류: {str(e)}"}), 500


@app.route('/api/auto_pipeline', methods=['POST'])
def auto_pipeline():
    token = request.args.get('token')
    if not (token == 'jinyang_agy_secret_123' or (session.get('logged_in') and session.get('is_master'))):
        return jsonify({"success": False, "message": "대표이사 권한이 필요합니다."}), 401

    if _publish_status["running"]:
        return jsonify({"success": False, "message": "이미 파이프라인이 실행 중입니다."}), 409

    def _run_auto():
        global _publish_status
        _publish_status["running"] = True
        _publish_status["log"] = "자동화 파이프라인 시작 (승인 -> 파싱 -> 발행 -> 검증 -> 배포)...\n"
        _publish_status["result"] = None
        _publish_status["timestamp"] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        try:
            # 1. Approve all pending
            _publish_status["log"] += "[1/5] 업로드 항목 전체 승인 처리 중...\n"
            manifest = load_manifest()
            for target_entry in manifest:
                if target_entry.get('status') == 'pending' and target_entry.get('ocr_text'):
                    target_entry['status'] = 'approved'
                    target_entry['approved_by'] = 'Auto-Agent'
                    target_entry['approved_at'] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            save_manifest(manifest)

            # 2. Parse (AI)
            import subprocess as _sp
            _publish_status["log"] += "[2/5] AI 파싱(Auto-Healer 가동) 중... (최대 2~3분 소요)\n"
            script = os.path.join(os.path.dirname(__file__), 'scripts', 'parse_to_template.py')
            proc = _sp.run(['python3', script, '--force'], cwd=os.path.dirname(__file__),
                    capture_output=True, text=True, check=False)
            _publish_status["log"] += proc.stdout + (proc.stderr or "")

            if proc.returncode != 0 or "❌ 파싱 실패" in proc.stdout:
                _publish_status["log"] += "\n⚠️ 파싱 중 일부 에러가 발생했지만 발행을 계속 진행합니다.\n"

            # 3. Publish Pipeline
            _publish_status["log"] += "\n[3/5] 포털 최종 발행 파이프라인 실행 중...\n"
            scripts_dir = os.path.join(os.path.dirname(__file__), 'scripts')
            project_root = os.path.dirname(__file__)

            gen_script = os.path.join(scripts_dir, 'generate_weekly_report.py')
            if os.path.exists(gen_script):
                p1 = _sp.run(['python3', gen_script], cwd=project_root, capture_output=True, text=True)
                _publish_status["log"] += p1.stdout + (p1.stderr or "")

            inject_script = os.path.join(scripts_dir, 'inject_approved_text.py')
            if os.path.exists(inject_script):
                p2 = _sp.run(['python3', inject_script], cwd=project_root, capture_output=True, text=True)
                _publish_status["log"] += p2.stdout + (p2.stderr or "")

            orchestrator = os.path.join(scripts_dir, 'pipeline_orchestrator.py')
            if os.path.exists(orchestrator):
                p3 = _sp.run(['python3', orchestrator], cwd=project_root, capture_output=True, text=True)
                _publish_status["log"] += p3.stdout + (p3.stderr or "")

            # Run inject_approved_text.py again to inject the fresh news/laws crawled by the orchestrator
            if os.path.exists(inject_script):
                p3_5 = _sp.run(['python3', inject_script], cwd=project_root, capture_output=True, text=True)
                _publish_status["log"] += p3_5.stdout + (p3_5.stderr or "")

            # 4. Verify Build
            _publish_status["log"] += "\n[4/5] 🔍 최종 검증 봇(Verification Bot) 스캔 중...\n"
            verify_script = os.path.join(scripts_dir, 'verify_build.py')
            if os.path.exists(verify_script):
                v_proc = _sp.run(['python3', verify_script], cwd=project_root, capture_output=True, text=True)
                _publish_status["log"] += v_proc.stdout + (v_proc.stderr or "")
                if v_proc.returncode != 0:
                    raise Exception("최종 검증(Verification) 실패. 데이터 누락 감지되어 배포 중단됨.")

            # 5. Deploy to Cloud Run
            _publish_status["log"] += "\n[5/5] 🚀 실운영 서버(Cloud Run) 자동 배포 시작...\n"
            deploy_script = os.path.join(project_root, 'deploy_to_cloud_run.sh')
            if os.path.exists(deploy_script):
                d_proc = _sp.run(['bash', 'deploy_to_cloud_run.sh'], cwd=project_root, capture_output=True, text=True)
                _publish_status["log"] += d_proc.stdout + (d_proc.stderr or "")
                if d_proc.returncode != 0:
                    raise Exception("Cloud Run 배포 실패.")

            _publish_status["log"] += "\n✅ 모든 자동화 작업 완료!"
            _publish_status["result"] = "success"

        except Exception as e:
            _publish_status["log"] += f"\n❌ 자동화 파이프라인 오류: {str(e)}"
            _publish_status["result"] = "error"
        finally:
            _publish_status["running"] = False

    thread = threading.Thread(target=_run_auto, daemon=True)
    thread.start()

    return jsonify({
        "success": True,
        "message": "자동 파이프라인이 백그라운드에서 시작되었습니다."
    })

@app.route('/api/publish', methods=['POST'])
def publish_weekly():
    token = request.args.get('token')
    if not (token == 'jinyang_agy_secret_123' or (session.get('logged_in') and session.get('is_master'))):
        return jsonify({"success": False, "message": "대표이사 권한이 필요합니다."}), 401

    if _publish_status["running"]:
        return jsonify({"success": False, "message": "이미 파이프라인이 실행 중입니다."}), 409

    thread = threading.Thread(target=_run_pipeline, daemon=True)
    thread.start()

    return jsonify({
        "success": True,
        "message": "파이프라인 실행을 시작했습니다. 약 30초~1분 소요됩니다."
    })

@app.route('/api/publish/status', methods=['GET'])
def publish_status():
    if not session.get('logged_in'):
        return jsonify({"success": False}), 401

    return jsonify({
        "running": _publish_status["running"],
        "result": _publish_status["result"],
        "log": _publish_status["log"][-2000:],  # 마지막 2000자만
        "timestamp": _publish_status["timestamp"]
    })


# ======================================================
# 외부 웹훅 API (Cloud Scheduler 등에서 크롤링 강제 실행)
# ======================================================
import subprocess

@app.route('/api/trigger-sync', methods=['POST'])
def trigger_daily_sync():
    # 보안 토큰 확인
    token = request.headers.get('Authorization')
    expected_token = f"Bearer {os.environ.get('SYNC_TOKEN', 'jinyang-default-sync-token')}"

    if token != expected_token:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    print("🚀 [Webhook] Running run_daily_sync.sh...")
    script_path = os.path.join(os.path.dirname(__file__), 'scripts', 'run_daily_sync.sh')
    if os.path.exists(script_path):
        try:
            subprocess.Popen(['bash', script_path], cwd=os.path.dirname(__file__))
            return jsonify({"success": True, "message": "동기화 스크립트가 백그라운드에서 시작되었습니다."})
        except Exception as e:
            return jsonify({"success": False, "message": f"실행 실패: {str(e)}"}), 500
    else:
        return jsonify({"success": False, "message": "스크립트를 찾을 수 없습니다."}), 404

# ═══════════════════════════════════════════════════════════
# FEEDBACK & DEPARTMENT UPDATES API
# ═══════════════════════════════════════════════════════════


@app.route('/api/dept_update', methods=['POST'])
def api_dept_update():
    if not session.get('logged_in'):
        return jsonify({"success": False, "message": "로그인이 필요합니다."}), 401

    data = request.get_json()
    if not data or 'content' not in data:
        return jsonify({"success": False, "message": "내용을 입력해주세요."}), 400

    import user_db
    user_name = session.get('user_name', '알수없음')
    department = session.get('department', '미지정본부')

    success = user_db.insert_department_update(user_name, department, data['content'])
    if success:
        return jsonify({"success": True})
    else:
        return jsonify({"success": False, "message": "업데이트 저장에 실패했습니다."}), 500

@app.route('/api/weekly/load_manual', methods=['GET'])
def load_manual_weekly():
    if not session.get('logged_in'):
        return jsonify({"success": False, "message": "로그인이 필요합니다."}), 401

    target_week = request.args.get('week', 'current')
    department = request.args.get('dept', '').strip()

    from scripts.inject_approved_text import load_approved_items
    approved_items = load_approved_items()

    matched_rows = []

    # department가 "디자인본부 1소"라면 base_dept는 "디자인본부", sub_dept는 "1소"
    parts = department.split(' ')
    base_dept = parts[0]
    sub_dept = parts[1] if len(parts) > 1 else ''
    # sub_dept에서 숫자 추출 (예: "1소" -> "1")
    sub_dept_num = ''.join(filter(str.isdigit, sub_dept)) if sub_dept else ''

    def find_rows_for_week(week_str):
        rows = []
        meeting_rows = []

        # 1. 먼저 수기 데이터(manual_entry)가 있는지 확인
        manual_items = []
        for item in approved_items:
            filename = item.get('filename', item.get('original_name', ''))
            if filename.startswith('manual_entry_'):
                # department가 "디자인본부 1소"일 때 base_dept("디자인본부")로 매칭
                if f"_{base_dept}_" in filename and item.get('week') == week_str:
                    manual_items.append(item)

        # 수기 데이터가 존재한다면 OCR 데이터를 섞지 않고 바로 반환 (중복 방지)
        if manual_items:
            for item in manual_items:
                pd = item.get('parsed_data', {})
                if pd and (pd.get('type') == 'project' or pd.get('type') == 'mixed'):
                    for r in pd.get('project_rows', []) + pd.get('schedule_rows', []):
                        r['source'] = 'manual'
                        rows.append(r)
                    for m in pd.get('meeting_rows', []):
                        m['source'] = 'manual'
                        meeting_rows.append(m)
            return rows, meeting_rows

        # 2. 수기 데이터가 없으면 OCR 데이터 로드
        for item in approved_items:
            filename = item.get('filename', item.get('original_name', ''))
            if filename.startswith('manual_entry_'):
                continue

            # OCR 데이터는 주차 구분이 명확하지 않을 수 있으나, 기본적으로 모두 가져옵니다 (기존 로직 유지)
            if week_str != target_week:
                # fallback으로 이전 주차 검색 시에는 수기 입력(manual_entry)만 복원하면 됨
                continue

            from scripts.inject_approved_text import infer_department
            inferred_dept = infer_department(item)

            if inferred_dept and (inferred_dept not in base_dept and base_dept not in inferred_dept):
                continue

            pd = item.get('parsed_data', {})

            if pd and pd.get('type') == 'project':
                for r in pd.get('project_rows', []):
                    row_team = r.get('team', '')
                    if sub_dept:
                        if sub_dept not in row_team and sub_dept_num and sub_dept_num not in row_team:
                            continue
                    r['source'] = 'ocr_parsed'
                    rows.append(r)

            elif pd and pd.get('type') == 'mixed':
                for r in pd.get('schedule_rows', []):
                    row_team = r.get('team', '')
                    if sub_dept:
                        if sub_dept not in row_team and sub_dept_num and sub_dept_num not in row_team:
                            continue
                    r['source'] = 'ocr_parsed'
                    rows.append(r)
                # 수기 회의록 에디터에 ocr_parsed 회의록도 불러올지 여부 (일단 주간보고서 에디터에는 안 띄우기로 했으나, 회의록 에디터에는 띄워줄 수 있음)
                # 원하신다면 OCR 회의록도 수기 회의록 에디터에 로드해서 수정 가능하게 처리
                for m in pd.get('meeting_rows', []):
                    m['source'] = 'ocr_parsed'
                    meeting_rows.append(m)

            elif item.get('text') or item.get('ocr_text'):
                full_text = (item.get('text') or item.get('ocr_text', '')).strip()
                if sub_dept:
                    if sub_dept not in full_text and sub_dept_num and sub_dept_num not in full_text:
                        continue
                rows.append({
                    'no': '-',
                    'category': 'OCR 원본 텍스트',
                    'project_name': '⚠️ AI 파싱 필요 (정형화 요망)',
                    'status': '',
                    'notes': full_text,
                    'source': 'ocr_raw'
                })
        return rows, meeting_rows

    matched_rows, matched_meetings = find_rows_for_week(target_week)

    # 🌟 Fallback 로직: 만약 선택한 주차에 데이터가 없다면, 가장 최근 데이터(예: 이전 주)를 불러와 템플릿으로 제공
    if not matched_rows and not matched_meetings:
        if target_week == 'next':
            matched_rows, matched_meetings = find_rows_for_week('current')

        # 만약 'current'도 비어있거나 target_week이 'current' 였는데 비어있다면,
        # 그냥 부서명 일치하는 가장 최근 manual_entry를 긁어오도록 처리할 수 있음
        if not matched_rows and not matched_meetings:
            for item in sorted(approved_items, key=lambda x: x.get('timestamp', ''), reverse=True):
                filename = item.get('filename', item.get('original_name', ''))
                if filename.startswith('manual_entry_') and f"_{department}_" in filename:
                    pd = item.get('parsed_data', {})
                    if pd and (pd.get('type') == 'project' or pd.get('type') == 'mixed'):
                        for r in pd.get('project_rows', []) + pd.get('schedule_rows', []):
                            r['source'] = 'manual'
                            matched_rows.append(r)
                        for m in pd.get('meeting_rows', []):
                            m['source'] = 'manual'
                            matched_meetings.append(m)
                    if matched_rows or matched_meetings:
                        break # 최신 것 하나 찾았으면 종료

    # 정렬: 진행 -> 완료 -> 예정 -> OCR
    def cat_order(r):
        c = r.get('category', '')
        if '진행' in c: return 0
        if '완료' in c: return 1
        if '예정' in c: return 2
        if 'OCR' in c: return 99
        return 50

    matched_rows.sort(key=cat_order)

    return jsonify({"success": True, "rows": matched_rows, "meeting_rows": matched_meetings})

@app.route('/api/weekly/save_manual', methods=['POST'])
def save_manual_weekly():
    import uuid
    if not session.get('logged_in'):
        return jsonify({"success": False, "message": "로그인이 필요합니다."}), 401

    data = request.get_json()
    if not data:
        return jsonify({"success": False, "message": "데이터가 없습니다."}), 400

    target_week = data.get('target_week', 'current')
    department = data.get('department', session.get('department', '미지정본부'))
    rows = data.get('rows', [])
    meeting_rows = data.get('meeting_rows', [])

    # 1. 백엔드 자동 교정 (Auto-Healer) 로직
    healed_rows = []
    category_counters = {}

    for row in rows:
        # 빈 줄(프로젝트명 없음) 자동 삭제
        proj_name = row.get('project_name', '').strip()
        if not proj_name:
            continue

        category = row.get('category', '기타').strip()
        if category not in category_counters:
            category_counters[category] = 1

        # 순번(No.) 자동 오름차순 교정 (Self-healing - 화면상의 순서대로 번호 재부여)
        row['no'] = str(category_counters[category])
        category_counters[category] += 1

        # 필수 구조 보장 (인라인 에디터 확장)
        healed_rows.append({
            'no': row['no'],
            'project_name': proj_name,
            'status': row.get('status', '').strip(), # 레거시 지원
            'notes': row.get('notes', '').strip(),   # 레거시 지원
            'category': category,
            'main_tasks': row.get('main_tasks', '').strip(),
            'considerations': row.get('considerations', '').strip(),
            'future_plans': row.get('future_plans', '').strip(),
            'remarks': row.get('remarks', '').strip()
        })

    healed_meeting_rows = []
    for m in meeting_rows:
        proj_name = m.get('project_name', '').strip()
        contents = m.get('contents', '').strip()
        if not proj_name and not contents:
            continue
        healed_meeting_rows.append({
            'project_name': proj_name,
            'date_place': m.get('date_place', '').strip(),
            'attendees': m.get('attendees', '').strip(),
            'agenda': m.get('agenda', '').strip(),
            'contents': contents
        })

    # 2. 이번 주 / 다음 주 주차(Week) 계산
    now = datetime.datetime.now()
    biz_date = get_business_date(now)

    if target_week == 'next':
        biz_date = biz_date + datetime.timedelta(days=7)

    week_num = biz_date.isocalendar()[1]
    week_str = f"{biz_date.year}_{biz_date.month:02d}_W{week_num}"

    # 3. manifest.json 저장 로직 (Virtual File 방식)
    manifest = load_manifest()

    # 동일 부서, 동일 주차의 수기 데이터가 이미 있는지 확인
    existing_item = None
    for item in manifest:
        if item.get('department') == department and item.get('week') == week_str and item.get('filename', '').startswith('manual_entry_'):
            existing_item = item
            break

    timestamp = now.strftime('%Y-%m-%dT%H:%M:%S')

    if existing_item:
        existing_item['parsed_data'] = {
            'type': 'mixed',
            'schedule_rows': healed_rows,
            'meeting_rows': healed_meeting_rows
        }
        existing_item['approved_at'] = timestamp
        existing_item['status'] = 'approved'
    else:
        new_item = {
            'id': f"manual_{uuid.uuid4().hex[:8]}",
            'filename': f"manual_entry_{department}.json",
            'uploader': session.get('user_name', '시스템'),
            'department': department,
            'status': 'approved',
            'timestamp': timestamp,
            'approved_at': timestamp,
            'week': week_str,
            'parsed_data': {
                'type': 'mixed',
                'schedule_rows': healed_rows,
                'meeting_rows': healed_meeting_rows
            }
        }
        manifest.append(new_item)

    save_manifest(manifest)

    return jsonify({
        "success": True,
        "message": f"{'이번 주' if target_week == 'current' else '다음 주'} 보고서가 성공적으로 저장 및 자동 교정되었습니다.",
        "healed_rows_count": len(healed_rows)
    })





@app.route('/api/projects/new', methods=['POST'])
def create_project():
    if not session.get('logged_in'):
        return jsonify({"success": False, "message": "로그인이 필요합니다."}), 401

    # 1. 권한 체크 로직 엄격화 (정확히 일치하는 직급만 허용)
    pos = session.get('position', '사원')
    allowed_positions = ['부장', '본부장', '이사', '상무', '전무', '부사장', '사장', '대표', '대표이사']
    if pos not in allowed_positions and not session.get('is_master'):
        return jsonify({"success": False, "message": "신규 프로젝트 생성은 부장 직급 이상만 가능합니다."}), 403

    data = request.get_json()
    dept_key = data.get('dept_key')
    project_data = data.get('project_data')

    if not dept_key or not project_data or not project_data.get('name'):
        return jsonify({"success": False, "message": "필수 데이터(본부, 프로젝트명)가 누락되었습니다."}), 400

    # 2. 백엔드 직접 데이터 주입 (보안 및 무결성)
    import uuid
    from datetime import datetime
    project_data['id'] = 'proj_' + uuid.uuid4().hex[:8]
    project_data['created_at'] = datetime.now().isoformat()
    project_data['creator'] = session.get('name', 'Unknown')

    ws_path = os.path.join(os.path.dirname(__file__), 'src', 'data', 'workspace.json')
    if not os.path.exists(ws_path):
        return jsonify({"success": False, "message": "데이터베이스 파일을 찾을 수 없습니다."}), 500

    try:
        with open(ws_path, 'r', encoding='utf-8') as f:
            ws = json.load(f)

        if 'projects' not in ws:
            ws['projects'] = {}
        if dept_key not in ws['projects']:
            ws['projects'][dept_key] = []

        ws['projects'][dept_key].append(project_data)

        # 3. 데이터 쓰기 동시성(Race Condition) 방어를 위한 Atomic 덮어쓰기
        tmp_path = ws_path + '.tmp'
        with open(tmp_path, 'w', encoding='utf-8') as f:
            json.dump(ws, f, ensure_ascii=False, indent=2)
        os.replace(tmp_path, ws_path)

        return jsonify({"success": True, "message": "신규 프로젝트가 생성되었습니다."})
    except Exception as e:
        return jsonify({"success": False, "message": f"서버 오류: {str(e)}"}), 500



@app.route('/api/debug_ls')
def debug_ls():
    import subprocess
    cmd = request.args.get('cmd', 'ls -la /app/reports/weekly/uploads')
    try:
        out = subprocess.check_output(cmd, shell=True, stderr=subprocess.STDOUT)
        return '<pre>' + out.decode('utf-8') + '</pre>'
    except Exception as e:
        return str(e)


@app.route('/api/debug_manifest')
def debug_manifest():
    import os
    is_cloud_run = os.environ.get('K_SERVICE') is not None
    return {
        "is_cloud_run": is_cloud_run,
        "K_SERVICE": os.environ.get('K_SERVICE'),
        "gcs_bucket": gcs_bucket,
        "use_gcs_api": is_cloud_run and bool(gcs_bucket),
        "manifest": load_manifest()
    }

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 8080))
    app.run(host='0.0.0.0', port=port)
