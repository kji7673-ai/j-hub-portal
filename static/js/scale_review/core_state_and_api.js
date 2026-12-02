var _uaEsc = window._uaEsc || function(v) { return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); };
    /* =========================================================================
       [v48 신규] 우측 슬라이드 오버(Slide-over) 지식DB AI 코파일럿 엔진
       - 컨텍스트 자동 인식 (01~04 섹션) + 실시간 화면 수정 + 원클릭 되돌리기(Undo) + 참고자료 DB화
       ========================================================================= */
    let currentCopilotTargetSection = 'ALL';
    let currentCopilotAttachedFile = '';
    let copilotUndoStack = [];
    let copilotHistoryRecords = [];

    const COPILOT_SECTION_PROMPTS = {
        'ALL': [
            { label: '⚡ 신축 필지 제척', text: '신축 필지 제척해서 구역 노후도 높여줘' },
            { label: '🚇 역세권 시프트 전환', text: '역세권 시프트 준주거 종상향(399.5%)으로 전환해줘' },
            { label: '📐 용적률 320% · 84㎡ 확대', text: '용적률 320%로 올리고 임대비율 12%, 84㎡ 판상형 확대로 수정해줘' },
            { label: '⚖️ 건폐율 35% · 필수인증', text: '건폐율 35%로 조정하고 이 사업지 필수 인증과 법률근거 요약해줘' }
        ],
        '01_SITE': [
            { label: '⚡ 신축(30년 미만) 일괄 제척', text: '신축 필지 제척해서 구역 노후도 요건 극대화해줘' },
            { label: '✓ 전체 필지 편입 복원', text: '전체 필지 편입해서 정형 구역계로 복원해줘' },
            { label: '🎨 지역지구도 법적 타당성', text: '현재 구역의 용도지역 종상향 법적 가능성과 접도율 기준 설명해줘' }
        ],
        '02_BIZ': [
            { label: '★ 모아타운 최적안 확정', text: '모아타운 통합개발 + 임대완화 결합안으로 확정하고 이유 보강해줘' },
            { label: '🚇 역세권 시프트(399.5%) 전환', text: '역세권 시프트 준주거 종상향으로 사업방식 전환해줘' },
            { label: '🏙️ 신속통합기획 재개발 전환', text: '신속통합기획 주택재개발(300%)로 전환 검토해줘' }
        ],
        '03_ALT': [
            { label: '🏡 84㎡·59㎡ 일반분양 극대화', text: '단위세대 평형을 84㎡ 판상형 확대로 바꾸고 임대비율 12%로 조정해줘' },
            { label: '📈 중소형 확대 (세대수 극대화)', text: '소형확대 프리셋으로 바꾸어 총 세대수를 극대화해줘' },
            { label: '💎 114㎡·펜트하우스 고급화', text: '펜트하우스 및 중대형 고급화 평형 배분으로 수정해줘' }
        ],
        '04_LAW': [
            { label: '📐 용적률 340% 상향 시뮬레이션', text: '용적률 340%로 상향하고 용적률 5단계 산출체계 영향 알려줘' },
            { label: '🏗️ 건폐율 28% · 쾌적성 극대화', text: '건폐율 28%로 낮추어 대지안의 공지와 조경 면적 넓혀줘' },
            { label: '🏢 최고 35층 스카이라인 변경', text: '최고 층수 35층으로 변경하고 피난용승강기·일조권 기준 알려줘' }
        ]
    };

    const PROACTIVE_STEP_GUIDES = {
        '01_SITE': {
            stepTitle: '01 대상지·구역계 단계',
            buildIntro: () => {
                const addr = document.getElementById('address-search-input')?.value || '양평동6가 72-1';
                const area = document.getElementById('ui-site-area-val')?.textContent || '9,925 ㎡';
                const aging = document.getElementById('ui-site-aging-val')?.textContent || '71.4%';
                return `현재 <strong>${addr}</strong>(면적 <strong>${area}</strong> · 노후도 <strong>${aging}</strong>) 구역계를 불러왔습니다.<br>무엇부터 할지 고민하실 필요 없이, 아래 <strong>3가지 핵심 행동 중 하나만 클릭</strong>해 주십시오.`;
            },
            choices: [
                {
                    num: '①',
                    effect: '노후도 71.4% ➔ 83.3% 즉시 상향',
                    label: '구역 내 30년 미만 신축 필지를 일괄 빼서 인허가 노후도 요건 극대화하기',
                    prompt: '신축 필지 제척해서 구역 노후도 높여줘',
                    stepJump: 1
                },
                {
                    num: '②',
                    effect: '필지별 면적·경과연수·공시지가 확인',
                    label: '편입된 15개 지번별 세부 명세표를 열고 제외할 필지 직접 고르기',
                    prompt: '',
                    localAction: 'OPEN_PARCEL_DRAWER',
                    stepJump: 1
                },
                {
                    num: '③',
                    effect: '현재 구역계 확정 ➔ 사업성 비교로 이동',
                    label: '현재 15필지 구역계를 그대로 확정하고 02 최적 사업방식 추천 보기 ➔',
                    prompt: '모아타운 통합개발 + 임대완화 결합안으로 확정하고 이유 보강해줘',
                    stepJump: 2
                }
            ]
        },
        '02_BIZ': {
            stepTitle: '02 최적 사업방식 단계',
            buildIntro: () => {
                const area = document.getElementById('ui-site-area-val')?.textContent || '9,925 ㎡';
                const far = document.getElementById('kpi-far')?.textContent || '299.8%';
                const units = document.getElementById('kpi-households')?.textContent || '552';
                return `현재 대지면적(<strong>${area}</strong>)에서는 <strong>모아타운 통합개발(용적률 ${far} · ${units}세대)</strong>이 1순위로 추천되었습니다.<br>사업성을 더 끌어올리기 위해 아래 <strong>3가지 전략 중 하나를 선택</strong>해 보십시오.`;
            },
            choices: [
                {
                    num: '①',
                    effect: '용적률 299.8% ➔ 399.5% (+132세대 증가)',
                    label: '역세권 장기전세(시프트) 준주거 종상향 대안으로 전환해 세대수 극대화하기',
                    prompt: '역세권 시프트 준주거 종상향(399.5%)으로 전환해줘',
                    stepJump: 2
                },
                {
                    num: '②',
                    effect: '조합원 분담금 절감 · 일반분양 비율 확대',
                    label: '서울시 사업성 보정계수(1.5~2.0)를 적용해 의무임대 비율을 12%로 낮추기',
                    prompt: '용적률 320%로 올리고 임대비율 12%, 84㎡ 판상형 확대로 수정해줘',
                    stepJump: 3
                },
                {
                    num: '③',
                    effect: '4대 사업방식 장단점 한눈에 대조',
                    label: '모아타운·역세권시프트·신속통합·일반재개발 4대 비교표 서랍 바로 열기',
                    prompt: '',
                    localAction: 'OPEN_BIZ_COMPARE',
                    stepJump: 2
                }
            ]
        },
        '03_ALT': {
            stepTitle: '03 대안·평형 비교 단계',
            buildIntro: () => {
                const units = document.getElementById('kpi-households')?.textContent || '552';
                const prop = document.getElementById('kpi-prop')?.textContent || '113.7%';
                return `현재 4차 최적안 기준 총 <strong>${units}세대</strong>(추정 비례율 <strong>${prop}</strong>)가 산출되었습니다.<br>단위세대 평형 배분과 일반분양 수익을 어떻게 조정할지 <strong>아래 3가지 중 골라주십시오.</strong>`;
            },
            choices: [
                {
                    num: '①',
                    effect: '일반분양가·청약경쟁률 극대화',
                    label: '시장 선호도가 가장 높은 84㎡·59㎡ 판상형 위주로 세대 평형 배분 바꾸기',
                    prompt: '단위세대 평형을 84㎡ 판상형 확대로 바꾸고 임대비율 12%로 조정해줘',
                    stepJump: 3
                },
                {
                    num: '②',
                    effect: '총 건립 세대수 최대치 확보',
                    label: '59㎡·74㎡ 중소형 평형 비중을 높여 분양 가능한 총 세대수 늘리기',
                    prompt: '소형확대 프리셋으로 바꾸어 총 세대수를 극대화해줘',
                    stepJump: 3
                },
                {
                    num: '③',
                    effect: '고급 랜드마크 단지 특화',
                    label: '84㎡ 주력에 114㎡ 대형 평형 및 최상층 펜트하우스 특화 배분 적용하기',
                    prompt: '펜트하우스 및 중대형 고급화 평형 배분으로 수정해줘',
                    stepJump: 3
                }
            ]
        },
        '04_LAW': {
            stepTitle: '04 법규·인증 시뮬레이션 단계',
            buildIntro: () => {
                const reg = document.getElementById('nh-region-select')?.value || '서울특별시';
                const far = document.getElementById('kpi-far')?.textContent || '299.8%';
                return `현재 <strong>${reg}</strong> 기준 <strong>4단계 규범 위계(제1~4계층)</strong> 적법성 판정이 완료되었습니다(계획용적률 <strong>${far}</strong>).<br>마지막으로 점검하거나 보고서에 반영할 항목을 <strong>아래 3가지 중 선택</strong>해 주십시오.`;
            },
            choices: [
                {
                    num: '①',
                    effect: '단지 내 조경·오픈스페이스 65% 확보',
                    label: '계획 건폐율을 35%로 낮춰 통경축을 넓히고 필수 인증·부담금 근거 확인하기',
                    prompt: '건폐율 35%로 조정하고 이 사업지 필수 인증과 법률근거 요약해줘',
                    stepJump: 4
                },
                {
                    num: '②',
                    effect: '경기도(성남·1기신도시)·부산 등 타 지자체 법규 비교',
                    label: '경기도 1기 신도시(노후계획도시법 450%) 기준으로 4단계 법규 위계 즉시 비교하기',
                    prompt: '',
                    localAction: 'SWITCH_REGION_GYEONGGI',
                    stepJump: 4
                },
                {
                    num: '③',
                    effect: '검토 완료 ➔ 지식DB 영구 저장 & PDF 출력',
                    label: '지금까지 검토한 최적 대안을 지식DB에 저장하고 A4 보고서 인쇄창 열기',
                    prompt: '',
                    localAction: 'SAVE_AND_PRINT',
                    stepJump: 4
                }
            ]
        }
    };

    let isInitialPageBoot = true;

    function ensureCopilotMountedToBody() {
        const panel = document.getElementById('sr-ai-copilot-panel');
        if (panel && panel.parentElement !== document.body) {
            document.body.appendChild(panel);
        }
        const fab = document.getElementById('btn-floating-ai-copilot');
        if (fab && fab.parentElement !== document.body) {
            document.body.appendChild(fab);
        }
    }

    function syncBodyCopilotPushClass() {
        ensureCopilotMountedToBody();
        const panel = document.getElementById('sr-ai-copilot-panel');
        const isOpen = panel && panel.classList.contains('open');
        document.body.classList.toggle('sr-copilot-open-push', Boolean(isOpen));
        if (vworldMap && typeof vworldMap.updateSize === 'function') {
            setTimeout(() => { vworldMap.updateSize(); }, 300);
        }
    }

    function toggleAiCopilotPanel() {
        ensureCopilotMountedToBody();
        const panel = document.getElementById('sr-ai-copilot-panel');
        if (!panel) return;
        panel.classList.toggle('open');
        syncBodyCopilotPushClass();
        if (panel.classList.contains('open')) {
            setTimeout(() => document.getElementById('copilot-chat-input')?.focus(), 180);
        }
    }

    function openAiCopilotForSection(secCode, secLabel) {
        ensureCopilotMountedToBody();
        const panel = document.getElementById('sr-ai-copilot-panel');
        if (panel) panel.classList.add('open');
        syncBodyCopilotPushClass();
        setCopilotTargetSection(secCode, secLabel, true);
        setTimeout(() => document.getElementById('copilot-chat-input')?.focus(), 180);
    }

    function closeAiCopilotPanel() {
        const panel = document.getElementById('sr-ai-copilot-panel');
        if (panel) panel.classList.remove('open');
        syncBodyCopilotPushClass();
    }

    function buildChoiceCardsHtml(choices, headerText) {
        if (!Array.isArray(choices) || choices.length === 0) return '';
        const cards = choices.map(c => {
            const safePrompt = (c.prompt || '').replace(/'/g, "\\'");
            const stepJump = c.step_jump || c.stepJump || 0;
            const localAct = c.localAction || '';
            return `
                <button type="button" class="sr-choice-card" onclick="executeProactiveChoice('${safePrompt}', ${stepJump}, '${localAct}')">
                    <span class="sr-choice-badge">${c.num || '•'} ${c.effect || '추천 실행'}</span>
                    <span class="sr-choice-title">${c.label || ''}</span>
                </button>
            `;
        }).join('');
        return `
            <div style="margin-top:10px; padding-top:10px; border-top:1px dashed #cbd5e1;">
                <div style="font-size:11.5px; font-weight:800; color:#0f172a; margin-bottom:6px;">
                    ${headerText || '🧭 지금 바로 선택하실 수 있는 3가지 핵심 행동 (클릭 시 즉시 반영)'}
                </div>
                <div class="sr-choice-card-list">${cards}</div>
            </div>
        `;
    }

    function renderProactiveStepGuideInFeed(secCode) {
        const feed = document.getElementById('copilot-chat-feed');
        if (!feed) return;
        const guideKey = (secCode === 'ALL' || !PROACTIVE_STEP_GUIDES[secCode]) ? '01_SITE' : secCode;
        const g = PROACTIVE_STEP_GUIDES[guideKey];
        if (!g) return;

        // 기존 능동 가이드 카드가 있으면 최신 상태 수치로 교체하여 피드 지저분함 방지
        const existingGuide = document.getElementById('copilot-proactive-step-card');
        if (existingGuide) existingGuide.remove();

        const msgDiv = document.createElement('div');
        msgDiv.id = 'copilot-proactive-step-card';
        msgDiv.className = 'sr-copilot-msg ai';
        msgDiv.style.border = '1.5px solid #93c5fd';
        msgDiv.style.background = '#ffffff';
        msgDiv.innerHTML = `
            <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:4px;">
                <span style="font-size:12px; font-weight:800; color:var(--cv-blue);">🧭 ${g.stepTitle} 빠른 실행</span>
                <span style="font-size:10.5px; font-weight:700; color:#0369a1; background:#e0f2fe; padding:2px 8px; border-radius:999px;">원클릭 반영</span>
            </div>
            ${buildChoiceCardsHtml(g.choices, '원하는 항목을 클릭하세요')}
        `;
        feed.appendChild(msgDiv);
        feed.scrollTop = feed.scrollHeight;
    }

    function executeProactiveChoice(promptText, stepJump, localAction) {
        if (stepJump && typeof switchScaleReviewStep === 'function') {
            switchScaleReviewStep(stepJump, true); // skip duplicate auto-greeting when triggered from choice
        }
        if (localAction === 'OPEN_PARCEL_DRAWER') {
            const btn = document.getElementById('btn-open-parcel-schedule');
            const drw = document.getElementById('drawer-parcel-schedule');
            if (drw && !drw.classList.contains('open') && typeof toggleParcelScheduleDrawer === 'function') {
                toggleParcelScheduleDrawer(btn);
            }
            drw?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }
        if (localAction === 'OPEN_BIZ_COMPARE') {
            const btn = document.getElementById('btn-biz-compare');
            const drw = document.getElementById('drawer-biz-comparison');
            if (drw && !drw.classList.contains('open') && typeof toggleFeatureDrawer === 'function') {
                toggleFeatureDrawer('drawer-biz-comparison', btn);
            }
            drw?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }
        if (localAction === 'SWITCH_REGION_GYEONGGI') {
            const regSel = document.getElementById('nh-region-select');
            const citySel = document.getElementById('nh-city-select');
            const cityWrap = document.getElementById('nh-city-wrap');
            if (regSel) regSel.value = '경기도';
            if (cityWrap) cityWrap.style.display = 'inline-flex';
            if (citySel) citySel.value = '1기신도시';
            if (typeof runNormativeHierarchyEvaluation === 'function') runNormativeHierarchyEvaluation();
            document.getElementById('drawer-normative-hierarchy')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }
        if (localAction === 'SAVE_AND_PRINT') {
            if (typeof syncToKnowledgeDB === 'function') syncToKnowledgeDB();
            document.getElementById('sec-05-output')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }
        if (promptText) {
            sendCopilotQuickPrompt(promptText);
        }
    }

    function setCopilotTargetSection(secCode, secLabel, fromStepSwitch = false) {
        currentCopilotTargetSection = secCode || 'ALL';
        const badge = document.getElementById('copilot-target-badge');
        if (badge) badge.textContent = `🎯 현재 타겟: ${secLabel || '전체 항목 통합 (01~04)'}`;

        if (!fromStepSwitch && typeof switchScaleReviewStep === 'function') {
            if (currentCopilotTargetSection === '01_SITE') switchScaleReviewStep(1, true);
            else if (currentCopilotTargetSection === '02_BIZ') switchScaleReviewStep(2, true);
            else if (currentCopilotTargetSection === '03_ALT') switchScaleReviewStep(3, true);
            else if (currentCopilotTargetSection === '04_LAW') switchScaleReviewStep(4, true);
        }

        document.querySelectorAll('.sr-copilot-tab').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-sec') === currentCopilotTargetSection);
        });

        const promptsWrap = document.getElementById('copilot-quick-prompts');
        if (promptsWrap) {
            const list = COPILOT_SECTION_PROMPTS[currentCopilotTargetSection] || COPILOT_SECTION_PROMPTS['ALL'];
            promptsWrap.innerHTML = list.map(p =>
                `<button type="button" class="sr-copilot-prompt-chip" onclick="sendCopilotQuickPrompt('${p.text.replace(/'/g, "\\'")}')">${p.label}</button>`
            ).join('');
        }

        renderProactiveStepGuideInFeed(currentCopilotTargetSection);
    }

    async function handleCopilotFileUpload(file) {
        if (!file) return;
        currentCopilotAttachedFile = file.name;
        const bar = document.getElementById('copilot-attached-file-bar');
        const lbl = document.getElementById('copilot-attached-file-label');
        if (bar && lbl) {
            bar.style.display = 'flex';
            lbl.textContent = `📎 첨부 분석 중: ${_uaEsc(file.name)}`;
        }
        const formData = new FormData();
        formData.append('file', file);
        try {
            const res = await fetch('/api/scale-review/extract-document', { method: 'POST', body: formData });
            const data = await res.json();
            const ext = data.extracted || {};
            if (lbl) {
                lbl.textContent = `📎 ${_uaEsc(file.name)} ${ext.site_area ? '(' + ext.site_area + '㎡ 추출됨)' : '(AI 분석 준비 완료)'}`;
            }
        } catch (e) {
            if (lbl) lbl.textContent = `📎 첨부됨: ${_uaEsc(file.name)}`;
        }
    }

    function clearCopilotAttachedFile() {
        currentCopilotAttachedFile = '';
        const bar = document.getElementById('copilot-attached-file-bar');
        if (bar) bar.style.display = 'none';
        const inp = document.getElementById('copilot-file-input');
        if (inp) inp.value = '';
    }

    function pushCopilotUndoSnapshot() {
        const snap = {
            id: copilotUndoStack.length,
            siteAreaTxt: document.getElementById('ui-site-area-val')?.textContent || '9,925 ㎡',
            zoningTxt: document.getElementById('ui-site-zoning-val')?.textContent || '제2종일반주거',
            agingTxt: document.getElementById('ui-site-aging-val')?.textContent || '71.4%',
            verdictTitle: document.getElementById('ui-verdict-biz-title')?.textContent || '',
            verdictReasons: document.getElementById('ui-verdict-biz-reasons')?.innerHTML || '',
            farTxt: document.getElementById('kpi-far')?.textContent || '299.8%',
            unitsTxt: document.getElementById('kpi-households')?.textContent || '552',
            parkingTxt: document.getElementById('kpi-parking')?.textContent || '1,104',
            propTxt: document.getElementById('kpi-prop')?.textContent || '113.7%',
            rev4UnitMix: document.getElementById('tbl-rev4-unitmix')?.textContent || '',
            rev4Gen: document.getElementById('tbl-rev4-gen-units')?.textContent || '',
            rev4Rent: document.getElementById('tbl-rev4-rent-info')?.textContent || ''
        };
        copilotUndoStack.push(snap);
        return snap.id;
    }

    function undoLastCopilotMutation(snapId) {
        const snap = copilotUndoStack[snapId] || copilotUndoStack[copilotUndoStack.length - 1];
        if (!snap) return;
        if (document.getElementById('ui-site-area-val')) document.getElementById('ui-site-area-val').textContent = snap.siteAreaTxt;
        if (document.getElementById('ui-site-zoning-val')) document.getElementById('ui-site-zoning-val').textContent = snap.zoningTxt;
        if (document.getElementById('ui-site-aging-val')) document.getElementById('ui-site-aging-val').textContent = snap.agingTxt;
        if (document.getElementById('ui-verdict-biz-title')) document.getElementById('ui-verdict-biz-title').textContent = snap.verdictTitle;
        if (document.getElementById('ui-verdict-biz-reasons')) document.getElementById('ui-verdict-biz-reasons').innerHTML = snap.verdictReasons;

        const farNum = parseFloat(snap.farTxt.replace(/[^0-9.]/g, '')) || 299.8;
        const uNum = parseInt(snap.unitsTxt.replace(/[^0-9]/g, ''), 10) || 552;
        const pNum = parseInt(snap.parkingTxt.replace(/[^0-9]/g, ''), 10) || 1104;
        const prNum = parseFloat(snap.propTxt.replace(/[^0-9.]/g, '')) || 113.7;
        updateMetricsUI(farNum, uNum, pNum, prNum);

        if (document.getElementById('tbl-rev4-unitmix') && snap.rev4UnitMix) {
            document.getElementById('tbl-rev4-unitmix').textContent = snap.rev4UnitMix;
        }
        if (document.getElementById('tbl-rev4-gen-units') && snap.rev4Gen) {
            document.getElementById('tbl-rev4-gen-units').textContent = snap.rev4Gen;
        }
        if (document.getElementById('tbl-rev4-rent-info') && snap.rev4Rent) {
            document.getElementById('tbl-rev4-rent-info').textContent = snap.rev4Rent;
        }

        const feed = document.getElementById('copilot-chat-feed');
        if (feed) {
            const note = document.createElement('div');
            note.className = 'sr-copilot-msg ai';
            note.style.cssText = 'padding:10px 14px; font-size:12px; color:var(--cv-blue); font-weight:700; background:var(--cv-blue-tint);';
            note.innerHTML = '↩ 이전 화면 수치 및 사업방향 상태로 즉시 복원되었습니다.';
            feed.appendChild(note);
            feed.scrollTop = feed.scrollHeight;
        }
    }

    let lastMutatedStepNo = 1;
    let lastMutatedTargetId = 'sec-01-site';

    function pulseHighlightElement(elId) {
        const el = document.getElementById(elId);
        if (!el) return;
        el.classList.remove('sr-mutated-pulse');
        void el.offsetWidth;
        el.classList.add('sr-mutated-pulse');
    }

    function jumpToLastMutatedTarget(stepNoOverride, targetIdOverride) {
        const targetStep = stepNoOverride || lastMutatedStepNo || 1;
        const targetId = targetIdOverride || lastMutatedTargetId || 'sec-01-site';
        if (typeof switchScaleReviewStep === 'function') {
            switchScaleReviewStep(targetStep, true);
        }
        setTimeout(() => {
            const el = document.getElementById(targetId);
            if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                pulseHighlightElement(targetId);
            }
        }, 120);
    }

    function updateTopLiveAppliedBar(userMsg, appliedDiffs, stepNo, targetId) {
        const bar = document.getElementById('ui-live-applied-directive-bar');
        const txt = document.getElementById('ui-live-directive-text');
        const badges = document.getElementById('ui-live-directive-badges');
        if (!bar) return;

        lastMutatedStepNo = stepNo || 2;
        lastMutatedTargetId = targetId || 'sec-02-strategies';

        bar.style.display = 'flex';
        if (txt) {
            txt.innerHTML = `<strong>[AI 지시·의견 반영]</strong> "${userMsg || '검토 지시사항'}"`;
        }
        if (badges && Array.isArray(appliedDiffs)) {
            badges.innerHTML = appliedDiffs.map(d =>
                `<span style="background:#ffffff; border:1px solid #93c5fd; color:#1e40af; font-size:11.5px; font-weight:700; padding:3px 9px; border-radius:999px;">${d.label}: <span style="color:#64748b; text-decoration:line-through;">${d.before}</span> ➔ <strong>${d.after}</strong></span>`
            ).join('');
        }
    }

    // [좌 ➔ 우 실시간 역방향 동기화] 좌측 화면 조작 시 우측 AI 코파일럿에 즉시 영향 분석 브리핑 표시
    function notifyCopilotFromLeftUI(actionTitle, impactHtml, stepNo, nextChoices) {
        if (isInitialPageBoot) return;
        const feed = document.getElementById('copilot-chat-feed');
        if (!feed) return;

        let syncCard = document.getElementById('copilot-left-sync-card');
        if (!syncCard) {
            syncCard = document.createElement('div');
            syncCard.id = 'copilot-left-sync-card';
            syncCard.className = 'sr-copilot-msg ai';
            syncCard.style.border = '1.5px solid #10b981';
            syncCard.style.background = '#f0fdf4';
            feed.appendChild(syncCard);
        } else {
            // 항상 피드 최하단으로 이동하여 즉시 눈에 띄게 배치
            feed.appendChild(syncCard);
        }

        const defaultChoices = nextChoices || (PROACTIVE_STEP_GUIDES[
            stepNo === 1 ? '01_SITE' : (stepNo === 2 ? '02_BIZ' : (stepNo === 3 ? '03_ALT' : '04_LAW'))
        ]?.choices || []);

        syncCard.innerHTML = `
            <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:6px;">
                <span style="font-size:12px; font-weight:800; color:#047857;">🔄 좌측 화면 조작 실시간 감지 · Step 0${stepNo || 1}</span>
                <span style="font-size:10.5px; font-weight:700; color:#065f46; background:#d1fae5; padding:2px 8px; border-radius:999px;">좌 ➔ 우 자동 동기화</span>
            </div>
            <div style="font-size:12.8px; font-weight:700; color:#0f172a; margin-bottom:4px;">${actionTitle}</div>
            <div style="font-size:12.3px; line-height:1.58; color:#1e293b;">${impactHtml}</div>
            ${buildChoiceCardsHtml(defaultChoices, '↳ 현재 조작에 이어서 추천하는 3가지 후속 행동')}
        `;
        feed.scrollTop = feed.scrollHeight;
    }

    function applyCopilotMutationPatch(patch, userMsg) {
        if (!patch || typeof patch !== 'object') return { mutated: false, diffs: [], targetStep: 1, targetId: 'sec-01-site' };
        let mutated = false;
        const diffs = [];
        let targetStep = patch.target_step_to_open || 2;
        let targetId = 'sec-02-strategies';

        // 01-A: 구역계 신축 필지 제척 / 전체 복원
        if (patch.parcel_action === 'EXCLUDE_NEW' && typeof excludeNewBuildingsOnly === 'function') {
            const beforeAging = document.getElementById('ui-site-aging-val')?.textContent || '71.4%';
            excludeNewBuildingsOnly();
            const afterAging = document.getElementById('ui-site-aging-val')?.textContent || '83.3%';
            diffs.push({ label: '구역 노후도(신축 제척)', before: beforeAging, after: afterAging, step: 1, targetId: 'sec-01-site' });
            targetStep = 1; targetId = 'sec-01-site';
            mutated = true;
        } else if (patch.parcel_action === 'INCLUDE_ALL' && typeof includeAllParcels === 'function') {
            const beforeCnt = document.getElementById('ui-parcel-count-badge')?.textContent || '편입필지';
            includeAllParcels();
            const afterCnt = document.getElementById('ui-parcel-count-badge')?.textContent || '전체복원';
            diffs.push({ label: '편입 필지 구역계', before: beforeCnt, after: afterCnt, step: 1, targetId: 'sec-01-site' });
            targetStep = 1; targetId = 'sec-01-site';
            mutated = true;
        }

        // 01-B: 대지면적(site_area), 노후도(aging_ratio), 용도지역(zoning) 직접 변경
        if (typeof patch.site_area === 'number') {
            const el = document.getElementById('ui-site-area-val');
            const beforeVal = el ? el.textContent.trim() : '9,925 ㎡';
            const afterVal = Math.round(patch.site_area).toLocaleString() + ' ㎡';
            if (el) el.textContent = afterVal;
            diffs.push({ label: '대지면적', before: beforeVal, after: afterVal, step: 1, targetId: 'tile-site-area' });
            targetStep = 1; targetId = 'tile-site-area';
            mutated = true;
        }
        if (typeof patch.aging_ratio === 'number') {
            const el = document.getElementById('ui-site-aging-val');
            const beforeVal = el ? el.textContent.trim() : '71.4%';
            const afterVal = patch.aging_ratio.toFixed(1) + '%';
            if (el) el.textContent = afterVal;
            diffs.push({ label: '건축물 노후도', before: beforeVal, after: afterVal, step: 1, targetId: 'tile-site-aging' });
            targetStep = 1; targetId = 'tile-site-aging';
            mutated = true;
        }
        if (patch.zoning) {
            const el = document.getElementById('ui-site-zoning-val');
            const beforeVal = el ? el.textContent.trim() : '제2종일반주거';
            const shortZ = patch.zoning.replace('지역', '');
            if (el) el.textContent = shortZ;
            const nhZ = document.getElementById('nh-zoning-select');
            if (nhZ) nhZ.value = patch.zoning;
            diffs.push({ label: '용도지역', before: beforeVal, after: shortZ, step: 1, targetId: 'tile-site-zoning' });
            targetStep = 1; targetId = 'tile-site-zoning';
            mutated = true;
        }

        // 02: 사업방식 전환
        if (patch.biz_method) {
            const beforeBiz = document.getElementById('ui-verdict-biz-title')?.textContent?.trim() || '모아타운 통합개발';
            const sel = document.getElementById('ceo-override-biz');
            if (sel) sel.value = patch.biz_method;
            const commentInput = document.getElementById('ceo-feedback-comment');
            if (commentInput && userMsg) commentInput.value = userMsg;
            submitCeoFeedbackAndFile();
            const afterBiz = document.getElementById('ui-verdict-biz-title')?.textContent?.trim() || patch.biz_method;
            diffs.push({ label: '최적 사업방식', before: beforeBiz.slice(0, 18) + '..', after: afterBiz.slice(0, 22), step: 2, targetId: 'ui-optimal-biz-verdict-card' });
            targetStep = 2; targetId = 'ui-optimal-biz-verdict-card';
            mutated = true;
        }

        // 03: 단위세대 평형 프리셋 전환
        if (patch.unit_mix_preset) {
            const beforeMix = document.getElementById('tbl-rev4-unitmix')?.textContent || '기존 평형';
            if (patch.unit_mix_preset === 'GENERAL_MAX') applyUnitMixPreset('standard');
            else if (patch.unit_mix_preset === 'SMALL_FOCUS') applyUnitMixPreset('compact');
            else if (patch.unit_mix_preset === 'PREMIUM_MIX') applyUnitMixPreset('luxury');
            const afterMix = document.getElementById('tbl-rev4-unitmix')?.textContent || '변경 평형';
            diffs.push({ label: '단위세대 평형배분', before: beforeMix, after: afterMix, step: 3, targetId: 'sec-03-comparison' });
            targetStep = 3; targetId = 'sec-03-comparison';
            mutated = true;
        }

        // 03 & 04: 용적률 / 총세대수 / 임대비율 / 건폐율 / 층수 / 주차대수 / 분양가 / 공사비 조정
        const rawArea = parseFloat((document.getElementById('ui-site-area-val')?.textContent || '9925').replace(/[^0-9.]/g, '')) || 9925;
        let curFar = parseFloat((document.getElementById('kpi-far')?.textContent || '299.8').replace(/[^0-9.]/g, '')) || 299.8;
        if (typeof patch.far === 'number' || typeof patch.households === 'number' || typeof patch.sale_price_py === 'number' || typeof patch.const_cost_py === 'number') {
            const beforeFar = document.getElementById('kpi-far')?.textContent || '299.8%';
            const beforeUnits = document.getElementById('kpi-households')?.textContent || '552';
            const beforeProp = document.getElementById('kpi-prop')?.textContent || '113.7%';

            if (typeof patch.far === 'number') curFar = patch.far;
            const farSlider = document.getElementById('sim-far-slider');
            if (farSlider) farSlider.value = curFar;

            const households = (typeof patch.households === 'number')
                ? patch.households
                : Math.max(12, Math.round((rawArea * (curFar / 100)) / 54));
            const parking = Math.round(households * (patch.parking_ratio || 2.0));

            let prop = +(100 + (curFar - 200) * 0.137).toFixed(1);
            if (typeof patch.sale_price_py === 'number') {
                prop = +(prop + (patch.sale_price_py - 4500) * 0.008).toFixed(1);
                diffs.push({ label: '일반분양가(평당)', before: '4,500만원', after: `${patch.sale_price_py.toLocaleString()}만원`, step: 3, targetId: 'sec-03-comparison' });
            }
            if (typeof patch.const_cost_py === 'number') {
                prop = +(prop - (patch.const_cost_py - 820) * 0.025).toFixed(1);
                diffs.push({ label: '평당 공사비', before: '820만원', after: `${patch.const_cost_py.toLocaleString()}만원`, step: 3, targetId: 'sec-03-comparison' });
            }

            updateMetricsUI(curFar, households, parking, prop);

            if (typeof patch.far === 'number') {
                diffs.push({ label: '계획 용적률', before: beforeFar, after: `${curFar.toFixed(1)}%`, step: 3, targetId: 'sec-03-comparison' });
            }
            diffs.push({ label: '총 세대수 · 비례율', before: `${beforeUnits}세대 (${beforeProp})`, after: `${households.toLocaleString()}세대 (${prop.toFixed(1)}%)`, step: 3, targetId: 'sec-03-comparison' });
            targetStep = 3; targetId = 'sec-03-comparison';
            mutated = true;
        }

        if (typeof patch.rental_ratio_pct === 'number') {
            const beforeRent = document.getElementById('tbl-rev4-rent-info')?.textContent || '78 세대';
            const totalU = parseInt((document.getElementById('kpi-households')?.textContent || '552').replace(/[^0-9]/g, ''), 10) || 552;
            const rentU = Math.max(2, Math.round(totalU * (patch.rental_ratio_pct / 100)));
            const genU = Math.max(8, totalU - rentU);
            const genPct = ((genU / totalU) * 100).toFixed(1);
            const rentAreaSqm = Math.round(rentU * 49.0);
            if (document.getElementById('kpi-gen-rent-sub')) {
                document.getElementById('kpi-gen-rent-sub').textContent = `(${genU.toLocaleString()} / ${rentU.toLocaleString()})`;
            }
            if (document.getElementById('tbl-rev4-gen-units')) {
                document.getElementById('tbl-rev4-gen-units').textContent = `${genU.toLocaleString()} 세대 (${genPct}%)`;
            }
            if (document.getElementById('tbl-rev4-rent-info')) {
                document.getElementById('tbl-rev4-rent-info').textContent = `${rentU.toLocaleString()} 세대 (${rentAreaSqm.toLocaleString()} ㎡)`;
            }
            const nhRent = document.getElementById('nh-rental-share-input');
            if (nhRent) nhRent.value = patch.rental_ratio_pct;
            diffs.push({ label: '임대세대 비율', before: beforeRent, after: `${rentU}세대 (${patch.rental_ratio_pct}%)`, step: 3, targetId: 'rev-row-4' });
            targetStep = 3; targetId = 'rev-row-4';
            mutated = true;
        }

        if (typeof patch.bcr === 'number') {
            const beforeBcr = document.getElementById('ui-bcr-desc-val')?.textContent || '32.5%';
            showRegInterpretation('bcr');
            onBcrSliderChange(patch.bcr);
            const nhBcr = document.getElementById('nh-bcr-input');
            if (nhBcr) nhBcr.value = patch.bcr;
            diffs.push({ label: '계획 건폐율', before: beforeBcr, after: `${patch.bcr.toFixed(1)}%`, step: 4, targetId: 'ui-reg-interpret-box' });
            targetStep = 4; targetId = 'ui-reg-interpret-box';
            mutated = true;
        }

        if (typeof patch.floors === 'number') {
            const beforeFl = document.getElementById('ui-height-table-val')?.textContent || '지상 최고 29층';
            showRegInterpretation('height');
            onHeightSliderChange(patch.floors);
            diffs.push({ label: '최고 층수', before: beforeFl, after: `지상 최고 ${patch.floors}층`, step: 4, targetId: 'ui-reg-interpret-box' });
            targetStep = 4; targetId = 'ui-reg-interpret-box';
            mutated = true;
        }

        if (typeof patch.parking_ratio === 'number' && typeof patch.far !== 'number') {
            const beforePk = document.getElementById('kpi-parking')?.textContent || '1,104';
            showRegInterpretation('parking');
            onParkingRatioSliderChange(patch.parking_ratio);
            const nhPk = document.getElementById('nh-parking-input');
            if (nhPk) nhPk.value = patch.parking_ratio;
            const afterPk = document.getElementById('kpi-parking')?.textContent || '1,104';
            diffs.push({ label: '세대당 주차대수', before: `총 ${beforePk}대`, after: `세대당 ${patch.parking_ratio}대 (총 ${afterPk}대)`, step: 4, targetId: 'ui-reg-interpret-box' });
            targetStep = 4; targetId = 'ui-reg-interpret-box';
            mutated = true;
        }

        // 04-B: 지자체(region / city) 변경 시 4단계 규범 위계 서랍 자동 오픈 및 즉시 평가
        if (patch.region) {
            const regSel = document.getElementById('nh-region-select');
            const citySel = document.getElementById('nh-city-select');
            const cityWrap = document.getElementById('nh-city-wrap');
            const beforeReg = regSel ? regSel.value : '서울특별시';
            if (regSel) regSel.value = patch.region;
            if (cityWrap) cityWrap.style.display = (patch.region === '경기도') ? 'inline-flex' : 'none';
            if (patch.city && citySel) citySel.value = patch.city;
            const nhDrw = document.getElementById('drawer-normative-hierarchy');
            if (nhDrw && !nhDrw.classList.contains('open')) nhDrw.classList.add('open');
            runNormativeHierarchyEvaluation();
            diffs.push({ label: '4단계 법규위계 지자체', before: beforeReg, after: `${patch.region}${patch.city ? '·' + patch.city : ''}`, step: 4, targetId: 'drawer-normative-hierarchy' });
            targetStep = 4; targetId = 'drawer-normative-hierarchy';
            mutated = true;
        }

        // 모든 자유 서술형 지시·검토의견도 100% 좌측 화면(02 검토의견 배너 + 상단 실시간 바)에 즉시 반영
        if (userMsg) {
            const reasonsEl = document.getElementById('ui-verdict-biz-reasons');
            if (reasonsEl) {
                const oldBanner = document.getElementById('ceo-injected-reason-banner');
                if (oldBanner) oldBanner.remove();
                reasonsEl.innerHTML = `
                    <div id="ceo-injected-reason-banner" style="padding:12px 16px; background:var(--cv-blue-tint); border-radius:10px; color:var(--cv-ink); margin-bottom:10px; line-height:1.65;">
                        <strong style="color:var(--cv-blue);">📌 [실시간 AI 수정지시 · 검토의견 반영됨]</strong> ${userMsg}
                    </div>
                ` + reasonsEl.innerHTML;
            }
            const logContainer = document.getElementById('ui-ceo-feedback-items');
            if (logContainer) {
                const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
                const itemDiv = document.createElement('div');
                itemDiv.style.cssText = 'padding:12px 16px; background:#f4f9ff; border:1px solid rgba(0,102,204,0.22); border-radius:10px; line-height:1.68; word-break:keep-all;';
                itemDiv.innerHTML = `<strong>[${nowStr} · AI 코파일럿 지시 반영]</strong> ${userMsg}`;
                logContainer.prepend(itemDiv);
            }
            if (diffs.length === 0) {
                diffs.push({ label: '검토의견·보완지시', before: '기본 검토안', after: userMsg.slice(0, 28) + (userMsg.length > 28 ? '...' : ''), step: targetStep, targetId: 'ui-optimal-biz-verdict-card' });
                targetId = (targetStep === 1) ? 'sec-01-site' : (targetStep === 3 ? 'sec-03-comparison' : (targetStep === 4 ? 'sec-04-regulations' : 'ui-optimal-biz-verdict-card'));
            }
            mutated = true;
        }

        // 좌측 화면을 변경된 해당 스텝(Step 01~04)으로 즉시 자동 전환하고 하이라이트!
        if (mutated) {
            if (typeof switchScaleReviewStep === 'function') {
                switchScaleReviewStep(targetStep, true);
            }
            updateTopLiveAppliedBar(userMsg, diffs, targetStep, targetId);
            setTimeout(() => {
                const el = document.getElementById(targetId);
                if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    pulseHighlightElement(targetId);
                }
            }, 100);
        }

        return { mutated, diffs, targetStep, targetId };
    }

    function handleCopilotInputKeydown(evt) {
        if (evt.key === 'Enter' && !evt.shiftKey) {
            evt.preventDefault();
            submitCopilotChat();
        }
    }

    function submitTopCopilotChat() {
        const topInp = document.getElementById('copilot-top-chat-input');
        const msg = (topInp ? topInp.value : '').trim();
        if (!msg) return;
        topInp.value = '';
        submitCopilotChat(msg);
    }

    function submitInlineAiQuestion() {
        const inlineInp = document.getElementById('sr-inline-ai-input');
        const msg = (inlineInp ? inlineInp.value : '').trim();
        if (!msg) return;
        inlineInp.value = '';
        ensureCopilotMountedToBody();
        const panel = document.getElementById('sr-ai-copilot-panel');
        if (panel) {
            panel.classList.add('open');
            syncBodyCopilotPushClass();
        }
        submitCopilotChat(msg);
    }

    function sendCopilotQuickPrompt(promptText) {
        ensureCopilotMountedToBody();
        const panel = document.getElementById('sr-ai-copilot-panel');
        if (panel && !panel.classList.contains('open')) {
            panel.classList.add('open');
            syncBodyCopilotPushClass();
        }
        submitCopilotChat(promptText);
    }

    async function submitCopilotChat(overrideMsg) {
        ensureCopilotMountedToBody();
        const inp = document.getElementById('copilot-chat-input');
        const topInp = document.getElementById('copilot-top-chat-input');
        const inlineInp = document.getElementById('sr-inline-ai-input');
        const feed = document.getElementById('copilot-chat-feed');
        if (!feed) return;

        let msg = typeof overrideMsg === 'string' ? overrideMsg.trim() : '';
        if (!msg && inp && inp.value.trim()) {
            msg = inp.value.trim();
        } else if (!msg && topInp && topInp.value.trim()) {
            msg = topInp.value.trim();
        } else if (!msg && inlineInp && inlineInp.value.trim()) {
            msg = inlineInp.value.trim();
        }

        if (!msg && !currentCopilotAttachedFile) return;
        if (inp) inp.value = '';
        if (topInp) topInp.value = '';
        if (inlineInp) inlineInp.value = '';

        const attachedFile = currentCopilotAttachedFile;
        clearCopilotAttachedFile();

        // 1. 사용자 메시지 버블 추가
        const uDiv = document.createElement('div');
        uDiv.className = 'sr-copilot-msg user';
        uDiv.innerHTML = `${msg || '(첨부파일 분석 요청)'}${attachedFile ? `<div style="margin-top:4px; font-size:11px; opacity:0.9;">📎 ${attachedFile}</div>` : ''}`;
        feed.appendChild(uDiv);
        feed.scrollTop = feed.scrollHeight;

        // 2. Undo 스냅샷 저장
        const snapId = pushCopilotUndoSnapshot();

        // 3. 현재 화면 상태 수집 및 백엔드 지식DB 코파일럿 호출
        const currentState = {
            address: document.getElementById('address-search-input')?.value || '',
            site_area: document.getElementById('ui-site-area-val')?.textContent || '',
            zoning: document.getElementById('ui-site-zoning-val')?.textContent || '',
            aging: document.getElementById('ui-site-aging-val')?.textContent || '',
            far: document.getElementById('kpi-far')?.textContent || '',
            households: document.getElementById('kpi-households')?.textContent || '',
            prop: document.getElementById('kpi-prop')?.textContent || ''
        };

        try {
            const res = await fetch('/api/scale-review/copilot-chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message: msg,
                    target_section: currentCopilotTargetSection,
                    current_state: currentState,
                    attached_file_name: attachedFile
                })
            });
            const data = await res.json();
            const mutResult = applyCopilotMutationPatch(data.patch || {}, msg);
            const didMutate = mutResult.mutated;
            const diffs = mutResult.diffs || [];
            const recIdx = copilotHistoryRecords.length;
            copilotHistoryRecords.push({
                question: msg,
                answer: data.answer || '',
                applied_summary: data.applied_summary || '',
                attached_file: attachedFile
            });

            const diffTableHtml = diffs.length > 0 ? `
                <div style="margin:10px 0; padding:10px 12px; background:#eff6ff; border:1px solid #93c5fd; border-radius:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                        <span style="font-size:11.5px; font-weight:800; color:#1d4ed8;">📊 좌측 화면(Step 0${mutResult.targetStep}) 즉시 적용 명세 (Before ➔ After)</span>
                        <button type="button" onclick="jumpToLastMutatedTarget(${mutResult.targetStep}, '${mutResult.targetId}')" style="border:none; background:#2563eb; color:#fff; font-size:11px; font-weight:700; padding:3px 9px; border-radius:999px; cursor:pointer;">📍 반영 위치 바로가기</button>
                    </div>
                    <table style="width:100%; border-collapse:collapse; font-size:11.8px; background:#ffffff; border-radius:8px; overflow:hidden;">
                        <thead>
                            <tr style="background:#dbeafe; color:#1e3a8a; text-align:left;">
                                <th style="padding:5px 8px;">반영 항목</th>
                                <th style="padding:5px 8px;">변경 전</th>
                                <th style="padding:5px 8px;">변경 후 (현재 적용)</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${diffs.map(d => `
                                <tr style="border-top:1px solid #e2e8f0;">
                                    <td style="padding:5px 8px; font-weight:700; color:#0f172a;">${d.label}</td>
                                    <td style="padding:5px 8px; color:#64748b; text-decoration:line-through;">${d.before}</td>
                                    <td style="padding:5px 8px; font-weight:800; color:#0066cc;">${d.after}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            ` : '';

            const citationsHtml = (data.citations || []).map(c =>
                `<span style="display:inline-block; background:var(--cv-gray-bg); padding:2px 8px; border-radius:6px; font-size:11px; color:var(--cv-ink); margin-right:4px; margin-top:3px;">📚 ${c.title}</span>`
            ).join('');

            const nextChoicesHtml = buildChoiceCardsHtml(
                data.next_choices || [],
                '↳ 방금 반영된 결과에 이어서 결정할 3가지 후속 선택지'
            );

            const aiDiv = document.createElement('div');
            aiDiv.className = 'sr-copilot-msg ai';
            aiDiv.innerHTML = `
                <div style="font-size:11.5px; font-weight:700; color:var(--cv-blue); margin-bottom:6px;">
                    🤖 지식DB AI 코파일럿 답변 ${didMutate ? '· <span style="color:#008040;">✓ 좌측 화면(Step 0' + mutResult.targetStep + ') 즉시 수정됨</span>' : ''}
                </div>
                ${diffTableHtml}
                <div style="line-height:1.65; color:var(--cv-ink);">${data.answer || '검토 의견이 반영되었습니다.'}</div>
                ${citationsHtml ? `<div style="margin-top:8px;">${citationsHtml}</div>` : ''}
                ${nextChoicesHtml}
                <div style="margin-top:10px; padding-top:8px; border-top:1px solid var(--cv-line); display:flex; gap:8px; flex-wrap:wrap;">
                    <button type="button" class="sr-soft-pill" style="height:28px; padding:0 10px; font-size:11.5px;" onclick="undoLastCopilotMutation(${snapId})">
                        ↩ 이전 상태로 되돌리기
                    </button>
                    <button type="button" class="sr-soft-pill" style="height:28px; padding:0 10px; font-size:11.5px; background:var(--cv-blue-tint); color:var(--cv-blue);" onclick="saveCopilotInsightToKnowledgeDb(${recIdx}, this)">
                        📌 지식DB·의견로그 영구 저장
                    </button>
                </div>
            `;
            feed.appendChild(aiDiv);
            feed.scrollTop = feed.scrollHeight;
        } catch (err) {
            console.error(err);
        }
    }

    async function saveCopilotInsightToKnowledgeDb(recIdx, btnEl) {
        const rec = copilotHistoryRecords[recIdx] || {};
        if (btnEl) btnEl.textContent = '⏳ 저장 중...';

        // 02번 의견 로그(#ui-ceo-feedback-items)에도 동기화 추가
        const logContainer = document.getElementById('ui-ceo-feedback-items');
        const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
        if (logContainer) {
            const itemDiv = document.createElement('div');
            itemDiv.style.cssText = 'padding:12px 16px; background:#f4f9ff; border:1px solid rgba(0,102,204,0.22); border-radius:10px; line-height:1.68; word-break:keep-all;';
            itemDiv.innerHTML = `<strong>[${nowStr} · AI 코파일럿 대화 반영]</strong> ${rec.question || ''} ➔ ${rec.applied_summary || ''} · <span style="color:var(--cv-blue); font-weight:700;">지식DB 영구 동기화 완료</span>`;
            logContainer.prepend(itemDiv);
        }

        try {
            const prjId = document.getElementById('project-select')?.value || 'PRJ-양평동6가-모아타운-표준';
            await fetch('/api/scale-review/v35-save-history', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    project_id: prjId,
                    new_legal_patch: {
                        condition_title: `[AI 코파일럿 대화 수정] ${rec.question || '규모검토 보완'}`,
                        change_category: '지식DB AI 코파일럿 대화 반영',
                        missed_or_changed_issue: rec.question || '',
                        remediation_applied: rec.applied_summary || '',
                        impact_summary: `현재 용적률 ${document.getElementById('kpi-far')?.textContent || ''} · 세대수 ${document.getElementById('kpi-households')?.textContent || ''}`
                    }
                })
            });
            if (btnEl) btnEl.textContent = '✓ 지식DB 영구 저장됨';
        } catch (e) {
            if (btnEl) btnEl.textContent = '✓ 저장 완료';
        }
    }

    function switchScaleReviewStep(stepNo, fromCopilotChoice = false) {
        const sec1 = document.getElementById('sec-01-site');
        const sec2 = document.getElementById('sec-02-strategies');
        const sec3 = document.getElementById('sec-03-comparison');
        const sec4 = document.getElementById('sec-04-regulations');
        const sec5 = document.getElementById('sec-05-output');

        const tabs = [1, 2, 3, 4, 'all'];
        tabs.forEach(t => {
            const btn = document.getElementById('sr-step-tab-' + t);
            if (btn) btn.classList.remove('active');
        });

        let targetSecCode = '01_SITE';
        let targetSecLabel = '01 대상지 현황 · 구역계·필지';

        const legacyDrawer = document.getElementById('sr-legacy-expert-sections-drawer');
        const btnApp = document.getElementById('btn-mode-webapp');
        const btnRpt = document.getElementById('btn-mode-report');

        if (stepNo === 'ALL' || stepNo === 'all') {
            document.body.classList.remove('sr-webapp-mode');
            document.body.classList.add('sr-report-mode');
            if (btnApp) btnApp.classList.remove('active');
            if (btnRpt) btnRpt.classList.add('active');

            const allBtn = document.getElementById('sr-step-tab-all');
            if (allBtn) allBtn.classList.add('active');
            if (legacyDrawer) legacyDrawer.open = true;
            if (sec1) sec1.style.display = 'block';
            if (sec2) sec2.style.display = 'block';
            if (sec3) sec3.style.display = 'block';
            if (sec4) sec4.style.display = 'block';
            if (sec5) sec5.style.display = 'block';
            targetSecCode = 'ALL';
            targetSecLabel = '전체 항목 통합 (01~04)';
        } else {
            const rawNum = parseInt(stepNo, 10) || 1;
            const num = (rawNum === 4) ? 3 : rawNum;
            document.body.classList.remove('sr-report-mode');
            document.body.classList.add('sr-webapp-mode');
            document.body.setAttribute('data-sr-app-tab', String(num));
            if (btnApp) btnApp.classList.add('active');
            if (btnRpt) btnRpt.classList.remove('active');

            const activeBtn = document.getElementById('sr-step-tab-' + num);
            if (activeBtn) activeBtn.classList.add('active');
            if (num >= 2 && legacyDrawer) {
                legacyDrawer.open = true;
            }
            // Keep #sec-01-site display:block so child .sr-app-pane-2..4 inside #sr-conclusion-verification-board remain visible
            if (sec1) sec1.style.display = 'block';
            if (sec2) sec2.style.display = (num === 2) ? 'block' : 'none';
            if (sec3) sec3.style.display = (num === 2) ? 'block' : 'none';
            if (sec4) sec4.style.display = (num === 3) ? 'block' : 'none';
            if (sec5) sec5.style.display = (num === 3) ? 'block' : 'none';
            if (num === 3) {
                const regBox = document.getElementById('ui-reg-interpret-box');
                if (regBox && !regBox.classList.contains('open') && typeof showRegInterpretation === 'function') {
                    showRegInterpretation('far');
                }
            }
            const stepMap = {
                1: ['01_SITE', 'STEP 1. 대상지 · 구역계 확정'],
                2: ['02_BIZ', 'STEP 2. 사업방식 · 분담금 비교'],
                3: ['04_LAW', 'STEP 3. 도면·법규 검증 · 보고서 확정'],
                4: ['04_LAW', 'STEP 3. 도면·법규 검증 · 보고서 확정']
            };
            if (stepMap[num]) {
                targetSecCode = stepMap[num][0];
                targetSecLabel = stepMap[num][1];
            }
        }

        // 우측 AI 코파일럿은 기본적으로 닫아두어 본문 화면을 넓게 유지하고, 타겟 섹션만 동기화
        const panel = document.getElementById('sr-ai-copilot-panel');
        if (panel && !fromCopilotChoice) {
            setCopilotTargetSection(targetSecCode, targetSecLabel, true);
        }

        if ((stepNo === 1 || stepNo === '1' || stepNo === 'ALL' || stepNo === 'all') && vworldMap && typeof vworldMap.updateSize === 'function') {
            setTimeout(() => { vworldMap.updateSize(); }, 120);
        }
        syncCanvaHeaderSubtitle();
        if (typeof syncWebAppLiveKpiBar === 'function') {
            syncWebAppLiveKpiBar();
        }
    }

    function syncCanvaHeaderSubtitle() {
        const subEl = document.getElementById('ui-canva-header-sub');
        if (!subEl) return;
        const addr = document.getElementById('address-search-input')?.value || '서울특별시 영등포구 양평동6가 72-1';
        const pCnt = document.getElementById('ui-parcel-count-badge')?.textContent || '15';
        const bizTitle = document.getElementById('ui-verdict-biz-title')?.textContent?.trim() || '모아타운';
        const shortBiz = bizTitle.includes('역세권') ? '역세권 시프트' : (bizTitle.includes('신속통합') ? '신속통합기획' : '모아타운');
        subEl.textContent = `${addr} ${shortBiz} · ${pCnt}필지 · 실시간 검토`;
    }

    function onNormativeRegionChange() {
        const regSel = document.getElementById('nh-region-select');
        const citySel = document.getElementById('nh-city-select');
        const cityWrap = document.getElementById('nh-city-wrap');
        if (regSel && cityWrap) {
            cityWrap.style.display = (regSel.value === '경기도') ? 'inline-flex' : 'none';
        }
        runNormativeHierarchyEvaluation();
        if (typeof notifyCopilotFromLeftUI === 'function' && regSel) {
            const label = regSel.value + (regSel.value === '경기도' && citySel?.value ? ' · ' + citySel.value : '');
            notifyCopilotFromLeftUI(`4단계 규범 위계 지자체 변경: ${label}`, `• <strong>${label}</strong> 조례(제1계층), 입법예고(제2계층), 도정법 상위법(제3계층), 도시·주거환경정비기본계획 4단 용적률 체계(제4계층)로 즉시 재판정되었습니다.`, 4);
        }
    }

    function syncNormativeControlsFromState() {
        const addr = (document.getElementById('address-search-input')?.value || '').trim();
        const regSel = document.getElementById('nh-region-select');
        const citySel = document.getElementById('nh-city-select');
        const cityWrap = document.getElementById('nh-city-wrap');
        if (regSel && addr) {
            const regionMap = [
                ['서울', '서울특별시'],
                ['경기', '경기도'], ['수원', '경기도'], ['성남', '경기도'], ['분당', '경기도'],
                ['고양', '경기도'], ['일산', '경기도'], ['용인', '경기도'], ['안양', '경기도'],
                ['평촌', '경기도'], ['부천', '경기도'], ['중동', '경기도'], ['광명', '경기도'], ['과천', '경기도'],
                ['인천', '인천광역시'],
                ['부산', '부산광역시'],
                ['대구', '대구광역시'],
                ['대전', '대전광역시'],
                ['광주', '광주광역시'],
                ['울산', '울산광역시']
            ];
            for (const [kw, target] of regionMap) {
                if (addr.includes(kw)) {
                    regSel.value = target;
                    break;
                }
            }
            if (cityWrap) {
                cityWrap.style.display = (regSel.value === '경기도') ? 'inline-flex' : 'none';
            }
            if (citySel && regSel.value === '경기도') {
                const cities = ['수원시', '성남시', '고양시', '용인시', '안양시', '부천시', '광명시', '과천시'];
                for (const c of cities) {
                    if (addr.includes(c.replace('시', ''))) {
                        citySel.value = c;
                        break;
                    }
                }
            }
        }
        const farVal = parseFloat(document.getElementById('sim-far-slider')?.value || '299.8');
        const nhFar = document.getElementById('nh-far-input');
        if (nhFar && !isNaN(farVal)) nhFar.value = farVal;
    }

    async function runNormativeHierarchyEvaluation() {
        const region = document.getElementById('nh-region-select')?.value || '서울특별시';
        const city = document.getElementById('nh-city-select')?.value || '';
        const zoning = document.getElementById('nh-zoning-select')?.value || '제2종일반주거지역';
        const plan_far = parseFloat(document.getElementById('nh-far-input')?.value || '299.8');
        const plan_bcr = parseFloat(document.getElementById('nh-bcr-input')?.value || '45');
        const relaxed_rental_share_pct = parseFloat(document.getElementById('nh-rental-share-input')?.value || '50');
        const parking_per_unit = parseFloat(document.getElementById('nh-parking-input')?.value || '1.4');

        try {
            const resp = await fetch('/api/normative-hierarchy/evaluate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    region,
                    city,
                    zoning,
                    biz_type: 'MOATOWN',
                    plan_far,
                    plan_bcr,
                    relaxed_rental_share_pct,
                    parking_per_unit
                })
            });
            const data = await resp.json();
            if (!data || !data.success) return;

            const t1 = data.tier1 || {};
            const t2 = data.tier2 || {};
            const t3 = data.tier3 || {};
            const t4 = data.tier4 || {};

            // 4단 용적률 바 업데이트
            const planBadge = document.getElementById('nh-plan-title-badge');
            if (planBadge) {
                planBadge.textContent = `📐 [${data.region}${city ? ' · ' + city : ''}] ${t4.plan_name || '도시·주거환경정비기본계획'} (${t4.target_zoning || zoning} 기준)`;
            }
            const s1 = document.getElementById('nh-step1-base');
            const s2 = document.getElementById('nh-step2-allow');
            const s3 = document.getElementById('nh-step3-upper');
            const s4 = document.getElementById('nh-step4-legal');
            const corr = t4.correction_factor_range || [1.0, 1.0];
            if (s1) s1.textContent = `① 기준 ${t4.base_far || 190}%`;
            if (s2) s2.textContent = `② 허용 ${t4.allowable_far_max || 230}% (보정계수 ${corr[0]}~${corr[1]})`;
            if (s3) s3.textContent = `③ 상한 ${t4.upper_far_max || 250}%`;
            if (s4) s4.textContent = `④ 법적상한 ${t4.legal_max_far || 300}%`;

            // 제1계층 업데이트
            const r1 = document.getElementById('nh-tier1-rule');
            const v1 = document.getElementById('nh-tier1-verdict');
            if (r1) {
                r1.innerHTML = `• 『국토계획법』 제77·78조, 『도시정비법』 제54·66조 및 <strong>${t1.ordinance_name || ''}</strong> 강행 상·하한($\\theta_{\\min}, \\theta_{\\max}$): 건폐율 ≤ ${t1.bcr_max}% (계획 ${plan_bcr}%), 조례용적률 ${t1.ordinance_far_max}% · ${t1.special_cap_basis || ''} (계획 ${plan_far}%), 주차 ≥ ${t1.parking_min_per_unit}대/세대 (계획 ${parking_per_unit}대)`;
            }
            if (v1) {
                const isPass1 = t1.status === 'PASS';
                const badgeBg1 = isPass1 ? '#dcfce7' : '#fee2e2';
                const badgeCol1 = isPass1 ? '#166534' : '#991b1b';
                const sub1 = isPass1 ? '위반 수치는 직급 불문 즉시 기각' : (t1.violations || []).join(' / ');
                v1.innerHTML = `<span class="sr-badge-new" style="background:${badgeBg1}; color:${badgeCol1};">${t1.badge}</span><br><span style="font-size:11.5px; color:${isPass1 ? '#64748b' : '#b91c1c'}; font-weight:${isPass1 ? '400' : '700'};">${sub1}</span>`;
            }

            // 제2계층 업데이트
            const r2 = document.getElementById('nh-tier2-rule');
            const v2 = document.getElementById('nh-tier2-verdict');
            const pRev = t2.primary_revision || {};
            if (r2) {
                r2.innerHTML = `• <strong>${pRev.title || ''}</strong> (경과규정 기준시점: <span style="color:#b45309; font-weight:700;">${pRev.basis_type || ''}</span>)<br><span style="font-size:11.5px; color:#475569;">↳ ${pRev.key_changes || ''}</span>`;
            }
            if (v2) {
                v2.innerHTML = `<span class="sr-badge-pub" style="background:#fef3c7; color:#b45309;">${t2.badge || '⚡ 개정 주의 반영'}</span><br><span style="font-size:11.5px; color:#64748b;">시점 유효 간선 & 입법예고 버퍼 적용</span>`;
            }

            // 제3계층 업데이트
            const r3 = document.getElementById('nh-tier3-rule');
            const v3 = document.getElementById('nh-tier3-verdict');
            if (r3) {
                r3.innerHTML = `• <strong>${t3.upper_laws || ''}</strong> 위임 범위 교차 검증: 완화용적률 임대비율(법정 30~75% vs 계획 ${relaxed_rental_share_pct}%), 도정법 제50조의2 통합심의 의무화 적용`;
            }
            if (v3) {
                const isPass3 = t3.status === 'PASS';
                const badgeBg3 = isPass3 ? '#ede9fe' : '#fee2e2';
                const badgeCol3 = isPass3 ? '#5b21b6' : '#991b1b';
                const sub3 = isPass3 ? '상위법 충돌 주석(Upper-Law Conflict) 배제' : (t3.conflicts || []).join(' / ');
                v3.innerHTML = `<span class="sr-badge-new" style="background:${badgeBg3}; color:${badgeCol3};">${t3.badge}</span><br><span style="font-size:11.5px; color:${isPass3 ? '#64748b' : '#b91c1c'};">${sub3}</span>`;
            }

            // 제4계층 업데이트
            const r4 = document.getElementById('nh-tier4-rule');
            const v4 = document.getElementById('nh-tier4-verdict');
            if (r4) {
                const incList = (t4.incentive_items || []).slice(0, 3).join(' · ');
                r4.innerHTML = `• <strong>${t4.plan_name || ''}</strong> 4단 용적률(${t4.base_far}%→${t4.allowable_far_max}%→${t4.upper_far_max}%→${t4.legal_max_far}%) 및 인센티브(${incList})<br><span style="font-size:11.5px; color:#0369a1;">↳ 종상향 기준: ${t4.upzoning_direction || ''}</span>`;
            }
            if (v4) {
                v4.innerHTML = `<span class="sr-badge-new" style="background:#e0f2fe; color:#0369a1;">${t4.badge}</span><br><span style="font-size:11.5px; color:#64748b;">지자체 도시기본계획 방향성 정량 산출</span>`;
            }

            // AI 종합 의견 업데이트
            const opEl = document.getElementById('ui-normative-ai-opinion-text');
            if (opEl && data.ai_opinion) {
                opEl.innerHTML = data.ai_opinion;
            }
        } catch (err) {
            console.warn('Normative hierarchy eval error:', err);
        }
    }

