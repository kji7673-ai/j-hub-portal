var _uaEsc = window._uaEsc || function(v) { return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); };
    window._srOpenVerificationDrawers = window._srOpenVerificationDrawers || {};
    function toggleSrOnDemandDrawer(drawerId) {
        window._srOpenVerificationDrawers[drawerId] = !window._srOpenVerificationDrawers[drawerId];
        syncSrOnDemandDrawersDOM();
    }
    function toggleAllSrOnDemandDrawers(openBool) {
        ['sr-ondemand-drawer-1', 'sr-ondemand-drawer-2', 'sr-ondemand-drawer-3', 'sr-ondemand-drawer-4', 'sr-ondemand-drawer-5'].forEach(id => {
            window._srOpenVerificationDrawers[id] = !!openBool;
        });
        syncSrOnDemandDrawersDOM();
    }
    function syncSrOnDemandDrawersDOM() {
        ['sr-ondemand-drawer-1', 'sr-ondemand-drawer-2', 'sr-ondemand-drawer-3', 'sr-ondemand-drawer-4', 'sr-ondemand-drawer-5'].forEach(id => {
            const el = document.getElementById(id);
            const arrow = document.getElementById(id + '-arrow');
            const isOpen = !!window._srOpenVerificationDrawers[id];
            if (el) el.style.display = isOpen ? 'block' : 'none';
            if (arrow) arrow.textContent = isOpen ? '▲ 접기' : '▼ 필요시 열기';
        });
    }

    async function confirmEvidenceItemLogic(checkId, confirmedBool, customMemo) {
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();
        const memoInput = document.getElementById('sr-logic-memo-' + checkId);
        const memoVal = (customMemo !== undefined) ? customMemo : (memoInput ? memoInput.value : '');
        const expNameEl = document.getElementById('sr-expert-name-input');
        const confirmed_by = (expNameEl ? expNameEl.value : '김중일').trim() || '김중일';
        try {
            await fetch('/api/scale-review/confirm-evidence-logic', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    address: ss.address,
                    check_id: checkId,
                    confirmed: confirmedBool,
                    expert_logic_memo: memoVal,
                    confirmed_by
                })
            });
            await refreshConclusionAndLayerVerification();
        } catch (err) {
            console.warn('confirmEvidenceItemLogic error:', err);
        }
    }

    function renderSeoulGangdongDeliberationGatePanel(dg) {
        const panel = document.getElementById('sr-seoul-gangdong-deliberation-gate-panel');
        if (!panel || !dg) return;

        const evals = dg.live_gate_evaluations || [];
        const cases = dg.benchmark_cases || [];

        const evalCardsHtml = evals.map(ev => {
            const isPass = (ev.status === 'PASS');
            const borderCol = isPass ? '#0284c7' : '#d97706';
            const badgeBg = isPass ? '#e0f2fe' : '#fef3c7';
            const badgeCol = isPass ? '#0369a1' : '#b45309';
            return `
                <div style="background:#ffffff; border:1.5px solid #cbd5e1; border-left:5px solid ${borderCol}; border-radius:12px; padding:12px 15px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
                        <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
                            <span style="background:#0f172a; color:#ffffff; font-size:11px; font-weight:800; padding:2px 9px; border-radius:999px;">${ev.gate_no}</span>
                            <strong style="font-size:13px; color:#0f172a;">${ev.title}</strong>
                        </div>
                        <span style="background:${badgeBg}; color:${badgeCol}; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">
                            ${ev.status_badge}
                        </span>
                    </div>
                    <div style="font-size:11.5px; font-weight:800; color:#0066cc; margin-bottom:5px;">
                        📐 본 사업지 적용 진단: ${ev.current_metric}
                    </div>
                    <div style="font-size:11.5px; color:#334155; line-height:1.45; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:7px 10px;">
                        💡 <strong>심의 통과 실전 풀이(How-to):</strong> ${ev.deliberation_solution}
                    </div>
                </div>
            `;
        }).join('');

        const casesRowsHtml = cases.map((c, idx) => {
            const pp = c.preset_params || {};
            const outlineHtml = c.building_outline_summary
                ? `<div style="margin-top:4px; padding:4px 7px; background:#f0f9ff; border:1px solid #bae6fd; border-radius:6px; font-size:10.5px; color:#0c4a6e; font-weight:700;">📐 ${c.building_outline_summary}</div>`
                : '';
            const actionMatrixHtml = Array.isArray(c.action_plan_matrix) && c.action_plan_matrix.length > 0
                ? `<div style="margin-top:6px; display:flex; flex-direction:column; gap:4px;">` +
                  c.action_plan_matrix.map(ap => `
                      <div style="background:#f8fafc; border:1px solid #cbd5e1; border-left:3px solid #0284c7; border-radius:6px; padding:5px 8px; font-size:10.5px; line-height:1.4;">
                          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:2px;">
                              <strong style="color:#0f172a;">[${ap.category || '심의조치'}]</strong>
                              <span style="background:#dcfce7; color:#15803d; font-weight:800; padding:1px 6px; border-radius:999px; font-size:9.5px;">${ap.status || '반영완료'}</span>
                          </div>
                          <div style="color:#64748b;"><strong>• 지적(Before):</strong> ${ap.issue_before || '-'}</div>
                          <div style="color:#0369a1; font-weight:700;"><strong>➔ 조치(After):</strong> ${ap.action_after || '-'}</div>
                      </div>
                  `).join('') +
                  `</div>`
                : '';
            const farLabel = c.target_far_pct != null ? `용적률 ${Number(c.target_far_pct).toFixed(2)}%` : '용적률 원문기준';
            const infraLabel = c.infra_ratio_pct != null ? `기반시설 ${Number(c.infra_ratio_pct).toFixed(1)}%` : '기반시설 원문기준';
            const roadLabel = c.entry_road_m != null ? `진입로 ${Number(c.entry_road_m).toFixed(0)}m` : '도로계획 원문기준';
            return `
                <tr style="border-bottom:1px solid #e2e8f0; background:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
                    <td style="padding:8px 10px; vertical-align:top;">
                        <span style="display:inline-block; background:#e0f2fe; color:#0369a1; font-size:10px; font-weight:800; padding:2px 7px; border-radius:999px; margin-bottom:3px;">${c.region}</span>
                        <div style="font-size:12px; font-weight:800; color:#0f172a;">${c.project_name}</div>
                        <div style="font-size:10.5px; color:#64748b;">📄 ${c.source_file}</div>
                        ${outlineHtml}
                    </td>
                    <td style="padding:8px 10px; font-size:11px; font-weight:700; color:#1e293b; vertical-align:top;">
                        <div>${c.zone_change}</div>
                        <div style="color:#0066cc; font-weight:800; margin-top:2px;">${farLabel} · ${infraLabel} · ${roadLabel}</div>
                        <div style="font-size:10.5px; color:#15803d; font-weight:800; margin-top:2px;">[${c.far_system}]</div>
                    </td>
                    <td style="padding:8px 10px; font-size:11.5px; color:#334155; line-height:1.45; max-width:520px; vertical-align:top;">
                        <div>${c.dept_and_committee_points}</div>
                        ${actionMatrixHtml}
                    </td>
                    <td style="padding:8px 10px; text-align:center; white-space:nowrap; vertical-align:top;" class="no-print">
                        <button type="button"
                                onclick="applyDeliberationBenchmarkCase('${c.case_id}', '${c.recommended_scenario || 'MAX_VALUE'}', ${Number(c.target_far_pct) || 300}, ${Number(pp.parking_per_unit) || 1.35}, ${Number(pp.community_ug_pct) || 60}, ${Number(pp.retail_ratio_pct) || 1.5}, ${Number(c.infra_ratio_pct) || 10.7}, ${Number(c.entry_road_m) || 10}, '${(c.project_name || '').replace(/'/g, '')}')"
                                style="height:30px; padding:0 12px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:11px; font-weight:800; cursor:pointer;">
                            ⚡ 이 심의 기준 적용
                        </button>
                    </td>
                </tr>
            `;
        }).join('');

        panel.innerHTML = `
            <div style="background:linear-gradient(180deg, #ffffff 0%, #f0f9ff 100%); border:2px solid #0284c7; border-radius:18px; padding:22px 24px; box-shadow:0 8px 24px rgba(2,132,199,0.08);">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
                    <div>
                        <div style="display:inline-flex; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap;">
                            <span style="background:#0f172a; color:#ffffff; font-size:11.5px; font-weight:800; padding:4px 12px; border-radius:999px;">
                                🏛️ 서울시 통합심의 & 강동구 도시·건축공동위 실전 심의 통과 기준 판정기 (Deliberation Gate)
                            </span>
                            <span style="background:#e0f2fe; color:#0369a1; font-size:11.5px; font-weight:800; padding:4px 10px; border-radius:999px;">
                                📂 ${dg.source_folder || '/Users/joongilkim/Desktop/04_개인자료/03_건축심의_및_도시정비/심의'} (${dg.total_scanned_files || 203}개 도서 연동)
                            </span>
                            <span style="background:#dcfce7; color:#15803d; font-size:11px; font-weight:800; padding:4px 10px; border-radius:999px;">
                                ⚡ Auto-Ingest 폴더 변경 실시간 감지 ON (최종 동기화: ${dg.updated_at || '2026-11-10'})
                            </span>
                        </div>
                        <h4 style="font-size:16.5px; font-weight:800; color:#0f172a; margin:0 0 4px 0;">
                            실제 서울시·강동구 심의 상정도서에서 추출한 [①현황·진입로 ➔ ②종상향·용적률 중첩완화 ➔ ③도시계획 풀이 ➔ ④부서협의 ➔ ⑤위원소견] 5대 기준 실시간 대조
                        </h4>
                        <p style="font-size:12px; color:#475569; margin:0;">
                            단순 법조문이 아닌 실제 심의에서 가결·조건부의결을 가른 <strong>세대수별 진입도로 폭(6/8/12m)·외딴섬 배제, 1·2종 가중평균 용적률, 모아주택 사업성 보정계수(1.5), 국토계획법 제78조제7항 중첩완화(335%), 건축한계선 3m·가로활성화 1/2·건축협정 지하주차장 통합</strong>을 본 사업지에 즉시 적용합니다.
                        </p>
                    </div>
                </div>

                <!-- 심의도서 로컬 폴더 실시간 스캔 바 -->
                <div style="background:#ffffff; border:1px solid #bae6fd; border-radius:12px; padding:10px 14px; margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;" class="no-print">
                    <div style="font-size:11.5px; font-weight:800; color:#0c4a6e;">
                        📂 심의도서(상정조서·통합심의PPT·부서협의·위원소견) 참조 폴더 경로 지정 스캔:
                    </div>
                    <div style="display:flex; gap:8px; flex:1; min-width:280px;">
                        <input type="text" id="sr-delib-folder-path-input"
                               value="${dg.source_folder || '/Users/joongilkim/Desktop/04_개인자료/03_건축심의_및_도시정비/심의'}"
                               style="flex:1; height:32px; border:1px solid #93c5fd; border-radius:8px; padding:0 10px; font-size:11.5px; color:#0f172a;">
                        <button type="button" onclick="scanSeoulGangdongDeliberationFolder()"
                                style="height:32px; padding:0 14px; border-radius:999px; background:#0284c7; color:#ffffff; border:none; font-size:11.5px; font-weight:800; cursor:pointer; white-space:nowrap;">
                            🔍 심의도서 폴더 스캔 · 기준 동기화
                        </button>
                    </div>
                    <span id="sr-delib-scan-msg" style="font-size:11.5px; font-weight:800; color:#15803d;"></span>
                </div>

                <!-- 5대 실전 심의 Gate 실시간 판정 카드 -->
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(340px, 1fr)); gap:10px; margin-bottom:16px;">
                    ${evalCardsHtml}
                </div>

                <!-- 서울시 통합심의 & 강동구 도시·건축공동위 실전 심의 상정 10대 레퍼런스 비교표 -->
                <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; padding:12px 14px;">
                    <div style="font-size:12.5px; font-weight:800; color:#0f172a; margin-bottom:8px;">
                        📑 서울시 통합심의(모아타운·가로주택·MP) & 강동구 도시·건축공동위 실제 상정도서 벤치마킹 (${cases.length}건) — [⚡ 이 심의 기준 적용] 클릭 시 건축개요에 즉시 반영됩니다
                    </div>
                    <div style="overflow-x:auto; max-height:360px; overflow-y:auto; border:1px solid #e2e8f0; border-radius:10px;">
                        <table style="width:100%; border-collapse:collapse; font-size:11.5px;">
                            <thead style="position:sticky; top:0; z-index:2;">
                                <tr style="background:#0f172a; color:#ffffff; font-weight:800;">
                                    <th style="padding:8px 10px; text-align:left;">심의 기관 · 실제 상정 안건명 (원본 도서)</th>
                                    <th style="padding:8px 10px; text-align:left;">종상향 · 용적률 체계 · 기반시설/진입로</th>
                                    <th style="padding:8px 10px; text-align:left;">부서 협의의견 · 심의위원 사전검토 · 도시계획적 풀이 핵심</th>
                                    <th style="padding:8px 10px; text-align:center;" class="no-print">심의기준 적용</th>
                                </tr>
                            </thead>
                            <tbody>${casesRowsHtml}</tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;
    }

    async function scanSeoulGangdongDeliberationFolder() {
        const input = document.getElementById('sr-delib-folder-path-input');
        const msgEl = document.getElementById('sr-delib-scan-msg');
        const folderPath = input ? input.value.trim() : '/Users/joongilkim/Desktop/04_개인자료/03_건축심의_및_도시정비/심의';
        if (msgEl) msgEl.textContent = '⏳ 심의도서 폴더 스캔 중...';
        try {
            const resp = await fetch('/api/scale-review/scan-deliberation-folder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ folder_path: folderPath })
            });
            const data = await resp.json();
            if (data && data.success) {
                if (msgEl) msgEl.textContent = data.message;
                await refreshConclusionAndLayerVerification();
            }
        } catch (err) {
            if (msgEl) msgEl.textContent = '⚠️ 스캔 오류: ' + err.message;
        }
    }

    async function applyDeliberationBenchmarkCase(caseId, recScen, targetFar, parkingPerUnit, commUgPct, retailRatioPct, infraPct, entryRoadM, projName) {
        if (recScen) {
            _activeConclusionScenarioId = recScen;
        }
        window._masterFunnelParams = window._masterFunnelParams || {};
        window._masterFunnelParams.parking_per_unit = parkingPerUnit;
        window._masterFunnelParams.community_underground_pct = commUgPct;
        window._masterFunnelParams.retail_ratio_pct = retailRatioPct;
        window._masterFunnelParams.infra_donation_pct = infraPct;
        window._masterFunnelParams.entry_road_m = entryRoadM;

        const msgEl = document.getElementById('sr-delib-scan-msg');
        if (msgEl) {
            msgEl.innerHTML = `✅ <strong>『${projName}』</strong> 심의 기준(용적률 ${targetFar}% · 기반시설 ${infraPct}% · 진입로 ${entryRoadM}m · 주차 ${parkingPerUnit}대)이 5단계 깔때기 및 건축개요에 적용되었습니다!`;
        }
        await refreshConclusionAndLayerVerification();
    }

    function renderSampleReferenceOutlinesPanel(samples) {
        const panel = document.getElementById('sr-sample-reference-outlines-panel');
        if (!panel || !Array.isArray(samples)) return;

        const rowsHtml = samples.map((s, idx) => `
            <tr style="border-bottom:1px solid #e2e8f0; background:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
                <td style="padding:8px 10px;">
                    <div style="font-size:12px; font-weight:800; color:#0f172a;">${s.project_name}</div>
                    <div style="font-size:10.5px; color:#0369a1; font-weight:700;">${s.project_type} · ${s.zoning_change}</div>
                </td>
                <td style="padding:8px 10px; text-align:right; font-size:11.5px;">
                    <strong>${Number(s.net_site_sqm).toLocaleString()}㎡</strong><br>
                    <span style="font-size:10px; color:#64748b;">(순부지율 ${Number(s.net_site_ratio_pct).toFixed(1)}%)</span>
                </td>
                <td style="padding:8px 10px; text-align:right; font-size:11.5px;">
                    건폐율 ${Number(s.bcr_pct).toFixed(1)}%<br>
                    <strong style="color:#0066cc;">용적률 ${Number(s.far_pct).toFixed(2)}%</strong>
                </td>
                <td style="padding:8px 10px; text-align:right; font-size:11.5px; font-weight:800; color:#0f172a;">
                    ${s.scale_str}<br>
                    <span style="color:#15803d;">총 ${Number(s.total_units).toLocaleString()}세대</span>
                </td>
                <td style="padding:8px 10px; text-align:right; font-size:11.5px;">
                    세대당 <strong>${Number(s.parking_per_unit).toFixed(2)}대</strong><br>
                    <span style="font-size:10px; color:#64748b;">(1대당 ${Number(s.parking_sqm_per_car).toFixed(1)}㎡)</span>
                </td>
                <td style="padding:8px 10px; font-size:11px; color:#334155; max-width:300px;">
                    ${s.key_lesson}
                    <div style="font-size:10px; color:#64748b; margin-top:2px;">📄 원본: ${s.source_file}</div>
                </td>
                <td style="padding:8px 10px; text-align:center;" class="no-print">
                    <button type="button" onclick="applySampleOutlineBenchmark(${idx})"
                            style="padding:6px 11px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:11px; font-weight:800; cursor:pointer; white-space:nowrap;">
                        ⚡ 이 개요 비율 적용 ↗
                    </button>
                </td>
            </tr>
        `).join('');

        panel.innerHTML = `
            <div style="background:linear-gradient(180deg, #ffffff 0%, #f8fafc 100%); border:2px solid #0284c7; border-radius:18px; padding:20px 22px; box-shadow:0 6px 20px rgba(2,132,199,0.08);">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
                    <div>
                        <div style="display:inline-flex; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap;">
                            <span style="background:#0284c7; color:#ffffff; font-size:11.5px; font-weight:800; padding:4px 12px; border-radius:999px;">
                                📂 사내 『샘플개요배치도』 실전 건축개요 전수 분석 DB (${samples.length}건) & 외부 파일·폴더 참조 엔진
                            </span>
                            <span style="background:#e0f2fe; color:#0369a1; font-size:11px; font-weight:800; padding:4px 10px; border-radius:999px;">
                                /Users/joongilkim/Desktop/03_업무자료/법규관련/샘플개요배치도 실시간 연동됨
                            </span>
                        </div>
                        <h4 style="font-size:16.5px; font-weight:800; color:#0f172a; margin:0 0 4px 0;">
                            우리 회사 실전 인허가 건축개요(면목역 모아타운 · 양재 역세권시프트 · 명일 도심복합 · 정릉 신통기획 등) 벤치마킹 및 신규 파일/폴더 참조
                        </h4>
                        <p style="font-size:12px; color:#475569; margin:0;">
                            사내 실전 샘플 개요서에서 추출한 <strong>실사용 대지비율 · 전용률(59형 73.4% / 84형 77.7%) · 지하주차장 1대당 면적(38.8㎡/대) · 보정계수 임대완화 기준</strong>이 기본 내장되어 있으며, 원하는 샘플의 <strong>[⚡ 이 개요 비율 적용]</strong>을 누르거나 신규 엑셀/PDF 파일·폴더를 지정해 즉시 참조할 수 있습니다.
                        </p>
                    </div>
                </div>

                <!-- 외부 엑셀/PDF 업로드 & 로컬 폴더 경로 스캔 컨트롤 바 -->
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(310px, 1fr)); gap:12px; background:#f0f9ff; border:1px solid #bae6fd; border-radius:12px; padding:12px 14px; margin-bottom:14px;" class="no-print">
                    <div>
                        <div style="font-size:11.5px; font-weight:800; color:#0c4a6e; margin-bottom:6px;">
                            ① 컴퓨터 내 건축개요 참조 폴더 경로 지정 스캔 (.xlsx 자동 파싱)
                        </div>
                        <div style="display:flex; gap:6px;">
                            <input type="text" id="sr-ref-folder-path-input"
                                   value="/Users/joongilkim/Desktop/03_업무자료/법규관련/샘플개요배치도"
                                   style="flex:1; height:34px; border:1px solid #93c5fd; border-radius:8px; padding:0 10px; font-size:11.5px; color:#0f172a; background:#ffffff;">
                            <button type="button" onclick="scanLocalReferenceOutlineFolder()"
                                    style="height:34px; padding:0 14px; border-radius:999px; background:#0284c7; color:#ffffff; border:none; font-size:11.5px; font-weight:800; cursor:pointer; white-space:nowrap;">
                                🔍 폴더 스캔·동기화
                            </button>
                        </div>
                    </div>
                    <div>
                        <div style="font-size:11.5px; font-weight:800; color:#0c4a6e; margin-bottom:6px;">
                            ② 참조할 건축개요 엑셀(.xlsx) 또는 PDF 파일 직접 업로드
                        </div>
                        <div style="display:flex; gap:6px; align-items:center;">
                            <input type="file" id="sr-ref-outline-file-input" accept=".xlsx,.xls,.pdf"
                                   style="flex:1; font-size:11.5px; color:#334155;">
                            <button type="button" onclick="uploadReferenceOutlineFile()"
                                    style="height:34px; padding:0 14px; border-radius:999px; background:#0f172a; color:#ffffff; border:none; font-size:11.5px; font-weight:800; cursor:pointer; white-space:nowrap;">
                                📤 파일 업로드·참조 추가
                            </button>
                        </div>
                    </div>
                </div>
                <div id="sr-ref-outline-status-msg" style="font-size:12px; font-weight:800; color:#15803d; margin-bottom:10px;"></div>

                <!-- 사내 실전 건축개요 레퍼런스 비교 테이블 -->
                <div style="overflow-x:auto; max-height:390px; overflow-y:auto; border:1px solid #cbd5e1; border-radius:12px;">
                    <table style="width:100%; border-collapse:collapse; font-size:11.5px;">
                        <thead style="position:sticky; top:0; z-index:2;">
                            <tr style="background:#0f172a; color:#ffffff; font-weight:800;">
                                <th style="padding:8px 10px; text-align:left;">실전 샘플 프로젝트명 (사업방식·종상향)</th>
                                <th style="padding:8px 10px; text-align:right;">실사용 대지면적</th>
                                <th style="padding:8px 10px; text-align:right;">건폐율 / 용적률</th>
                                <th style="padding:8px 10px; text-align:right;">층수 / 세대수</th>
                                <th style="padding:8px 10px; text-align:right;">주차계획 지표</th>
                                <th style="padding:8px 10px; text-align:left;">실무 설계 핵심 포인트 (추출 수식·특례)</th>
                                <th style="padding:8px 10px; text-align:center;" class="no-print">벤치마킹 적용</th>
                            </tr>
                        </thead>
                        <tbody>${rowsHtml}</tbody>
                    </table>
                </div>
            </div>
        `;
    }

    async function applySampleOutlineBenchmark(idx) {
        const samples = (_lastDerivedConclusionData && _lastDerivedConclusionData.sample_reference_outlines) || [];
        const s = samples[idx];
        if (!s) return;

        window._masterFunnelParams = window._masterFunnelParams || {};
        window._masterFunnelParams.parking_per_unit = Number(s.parking_per_unit) || 1.30;
        window._masterFunnelParams.parking_sqm_per_car = Number(s.parking_sqm_per_car) || 38.8;
        window._masterFunnelParams.retail_ratio_pct = Number(s.retail_ratio_pct) || 1.5;
        window._masterFunnelParams.community_underground_pct = Number(s.community_ug_pct) || 65.0;

        if (s.recommended_scenario) {
            _activeConclusionScenario = s.recommended_scenario;
        }
        await refreshConclusionAndLayerVerification(`사내 샘플 [${s.project_name}] 기준 적용: 용적률 ${Number(s.far_pct).toFixed(1)}%, 최고 ${s.max_floors}층 규모로 정밀 튜닝`);
        const msgEl = document.getElementById('sr-ref-outline-status-msg');
        if (msgEl) {
            msgEl.innerHTML = `✅ 사내 실전 레퍼런스 <strong>『${s.project_name}』</strong>의 설계 비율(용적률 ${Number(s.far_pct).toFixed(1)}% · 최고 ${s.max_floors}층 · 세대당 주차 ${s.parking_per_unit}대 · 1대당 주차면적 ${s.parking_sqm_per_car}㎡ · 커뮤니티 지하배치 ${s.community_ug_pct}%)이 현재 사업지 건축개요에 즉시 벤치마킹 반영되었습니다!`;
        }
    }

    async function scanLocalReferenceOutlineFolder() {
        const inp = document.getElementById('sr-ref-folder-path-input');
        const msgEl = document.getElementById('sr-ref-outline-status-msg');
        const folder_path = (inp ? inp.value : '').trim();
        if (msgEl) msgEl.textContent = '⏳ 지정된 로컬 폴더의 건축개요 파일들을 스캔·파싱 중입니다...';
        try {
            const resp = await fetch('/api/scale-review/import-reference-outline', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ folder_path })
            });
            const res = await resp.json();
            if (res && res.success) {
                if (_lastDerivedConclusionData) {
                    _lastDerivedConclusionData.sample_reference_outlines = res.samples;
                    renderSampleReferenceOutlinesPanel(res.samples);
                }
                const m2 = document.getElementById('sr-ref-outline-status-msg');
                if (m2) m2.innerHTML = res.message;
            }
        } catch (err) {
            if (msgEl) msgEl.textContent = '⚠️ 폴더 스캔 실패: ' + err.message;
        }
    }

    async function uploadReferenceOutlineFile() {
        const fileInp = document.getElementById('sr-ref-outline-file-input');
        const msgEl = document.getElementById('sr-ref-outline-status-msg');
        if (!fileInp || !fileInp.files || fileInp.files.length === 0) {
            if (msgEl) msgEl.textContent = '⚠️ 업로드할 건축개요 엑셀(.xlsx) 또는 PDF 파일을 먼저 선택해 주세요.';
            return;
        }
        const formData = new FormData();
        formData.append('file', fileInp.files[0]);
        if (msgEl) msgEl.textContent = '⏳ 업로드된 건축개요 파일을 분석하여 참조 아카이브에 등록 중입니다...';
        try {
            const resp = await fetch('/api/scale-review/import-reference-outline', {
                method: 'POST',
                body: formData
            });
            const res = await resp.json();
            if (res && res.success) {
                if (_lastDerivedConclusionData) {
                    _lastDerivedConclusionData.sample_reference_outlines = res.samples;
                    renderSampleReferenceOutlinesPanel(res.samples);
                }
                const m2 = document.getElementById('sr-ref-outline-status-msg');
                if (m2) m2.innerHTML = res.message;
            }
        } catch (err) {
            if (msgEl) msgEl.textContent = '⚠️ 파일 업로드 실패: ' + err.message;
        }
    }

    window._activePartnerDisciplineId = 'ECO_GREEN';

    function selectPartnerDisciplineTab(did) {
        window._activePartnerDisciplineId = did;
        if (_lastDerivedConclusionData && _lastDerivedConclusionData.partner_coordination_hub) {
            renderPartnerCoordinationHub(_lastDerivedConclusionData.partner_coordination_hub);
        }
    }

    function renderPartnerCoordinationHub(hub) {
        const panel = document.getElementById('sr-partner-coordination-hub-panel');
        if (!panel || !hub || !Array.isArray(hub.disciplines)) return;

        const list = hub.disciplines;
        const activeId = window._activePartnerDisciplineId || (list[0] && list[0].discipline_id) || 'ECO_GREEN';
        const cur = list.find(d => d.discipline_id === activeId) || list[0];
        if (!cur) return;

        const tp = cur.take_package || {};
        const tabsHtml = list.map(d => {
            const isSel = (d.discipline_id === cur.discipline_id);
            return `
                <button type="button" onclick="selectPartnerDisciplineTab('${d.discipline_id}')"
                        style="padding:8px 13px; border-radius:999px; border:${isSel ? '2px solid #0066cc' : '1px solid #cbd5e1'}; background:${isSel ? '#eff6ff' : '#ffffff'}; color:${isSel ? '#0066cc' : '#334155'}; font-size:12px; font-weight:800; cursor:pointer; transition:all 0.15s ease;">
                    ${d.discipline_name}
                </button>
            `;
        }).join('');

        const autoQuantitiesHtml = (tp.auto_quantities || []).map(q => `
            <li style="margin-bottom:4px; font-size:12px; color:#0f172a; font-weight:700;">✔️ ${q}</li>
        `).join('');

        const allSummaryRowsHtml = list.map(d => `
            <tr onclick="selectPartnerDisciplineTab('${d.discipline_id}')"
                style="cursor:pointer; border-bottom:1px solid #e2e8f0; background:${d.discipline_id === cur.discipline_id ? '#f0f9ff' : '#ffffff'};">
                <td style="padding:7px 10px; font-weight:800; color:#0f172a;">${d.discipline_name}</td>
                <td style="padding:7px 10px; font-weight:700; color:#334155;">${d.company_name} (${d.expert_name})</td>
                <td style="padding:7px 10px; font-weight:800; color:#0066cc;">${d.param_label}: ${d.param_value}</td>
                <td style="padding:7px 10px; font-size:11px; color:#475569;">📄 ${d.attachment_name}</td>
                <td style="padding:7px 10px; font-size:11px; color:#0369a1; font-weight:800;">📚 참고보고서 ${(d.reference_reports || []).length}건</td>
                <td style="padding:7px 10px; font-size:11px; color:#15803d; font-weight:800;">🔓 상호공유 활성 (${d.updated_at})</td>
            </tr>
        `).join('');

        const refReports = cur.reference_reports || [];
        const refReportsHtml = refReports.map(r => {
            const tagsHtml = (r.tags || []).map(t => `<span style="background:#e0f2fe; color:#0369a1; font-size:10.5px; font-weight:800; padding:2px 7px; border-radius:999px;">${String(t).startsWith('#') ? t : '#' + t}</span>`).join(' ');
            const cloudBtn = r.external_cloud_url ? `<a href="${r.external_cloud_url}" target="_blank" style="padding:4px 9px; border-radius:999px; background:#eff6ff; color:#0066cc; border:1px solid #bfdbfe; font-size:11px; font-weight:800; text-decoration:none;">☁️ 대용량 원본(클라우드) 열기 ↗</a>` : '';
            const titleText = r.report_title || r.project_name || '분야별 기술검토 보고서';
            const projType = r.project_type || r.biz_method || '정비사업';
            const uploadedAt = r.created_at || r.uploaded_at || '';
            const channelBadge = r.uploaded_channel ? `<span style="background:#f1f5f9; color:#334155; font-size:10.5px; font-weight:700; padding:2px 7px; border-radius:999px;">${r.uploaded_channel}</span>` : '';
            return `
                <div style="background:#ffffff; border:1.5px solid #cbd5e1; border-left:4px solid #0284c7; border-radius:12px; padding:12px 14px; display:flex; flex-direction:column; justify-content:space-between; gap:8px;">
                    <div>
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:5px;">
                            <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
                                <span style="background:#0f172a; color:#ffffff; font-size:10.5px; font-weight:800; padding:2px 8px; border-radius:999px;">${projType}</span>
                                <span style="background:#f0fdf4; color:#15803d; border:1px solid #bbf7d0; font-size:10.5px; font-weight:800; padding:2px 8px; border-radius:999px;">${r.storage_mode || '듀얼트랙 경량인덱스'}</span>
                                ${channelBadge}
                            </div>
                            <span style="font-size:11px; font-weight:800; color:#64748b;">📦 ${r.file_size_mb || 0}MB · ${uploadedAt}</span>
                        </div>
                        <div style="font-size:13px; font-weight:800; color:#0f172a; margin-bottom:4px;">
                            📑 ${titleText}
                        </div>
                        <div style="font-size:11.5px; color:#334155; line-height:1.45; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:8px 10px; margin-bottom:6px;">
                            <strong>[⚡ 경량 요약 인덱스 · 0.1초 즉시 열람]</strong> ${r.executive_summary || ''}
                        </div>
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                            <div style="display:flex; gap:4px; flex-wrap:wrap;">${tagsHtml}</div>
                            <span style="font-size:11px; color:#475569; font-weight:700;">🏢 ${r.company_name} (${r.expert_name}) · 📄 ${r.file_name}</span>
                        </div>
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; padding-top:6px; border-top:1px dashed #e2e8f0;">
                        <span style="font-size:11.5px; font-weight:800; color:#0f172a;">
                            🎯 핵심지표: <span style="color:#0066cc;">${r.key_metric_label || cur.param_label}</span>
                        </span>
                        <div style="display:flex; gap:6px; flex-wrap:wrap;">
                            ${cloudBtn}
                            <button type="button" onclick="applyDisciplineReportMetric('${cur.discipline_id}', '${cur.param_key}', ${Number(cur.param_value) || 1.5}, '${titleText.replace(/'/g, '')}')"
                                    style="padding:4px 10px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:11px; font-weight:800; cursor:pointer;">
                                ⚡ 이 보고서 기준 본 사업에 벤치마킹 적용
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        const savedLinkInfo = (window._partnerUploadLinksMap && window._partnerUploadLinksMap[cur.discipline_id]) || null;

        panel.innerHTML = `
            <div style="background:linear-gradient(180deg, #ffffff 0%, #f0fdf4 100%); border:2px solid #15803d; border-radius:18px; padding:22px 24px; box-shadow:0 8px 24px rgba(21,128,61,0.08);">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
                    <div>
                        <div style="display:inline-flex; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap;">
                            <span style="background:#15803d; color:#ffffff; font-size:11.5px; font-weight:800; padding:4px 12px; border-radius:999px;">
                                🤝 8대 건축 전분야 협력업체 통합 결정·조율 허브 (Give & Take Data Alliance)
                            </span>
                            <span style="background:#dcfce7; color:#166534; font-size:11.5px; font-weight:800; padding:4px 10px; border-radius:999px;">
                                친환경 · 교통 · 소방 · 도시 · 구조 · 설비 · 감평 · 시공 8대 분야 실시간 연동
                            </span>
                            <span style="background:#e0f2fe; color:#0369a1; font-size:11.5px; font-weight:800; padding:4px 10px; border-radius:999px;">
                                🚀 대용량 보고서 듀얼트랙(원본 스트리밍 + 0.1초 경량 인덱스) & 외부 보안 업로드 URL 지원
                            </span>
                        </div>
                        <h4 style="font-size:17px; font-weight:800; color:#0f172a; margin:0 0 4px 0;">
                            협력업체가 결정 기준과 사업별 보고서를 올리면(GIVE) ➔ 전체 건축개요에 즉시 반영되고 타 분야 통합 데이터 & 자사 물량산출서가 열립니다(TAKE)
                        </h4>
                        <p style="font-size:12.5px; color:#475569; margin:0;">
                            수백 MB에 달하는 교통영향평가서·소방PBD보고서·지반조사서도 <strong>① 협력업체 전용 1회용 보안 업로드 주소(URL) 발송</strong> 또는 <strong>② 사내 직접 업로드/클라우드 링크 등록</strong>으로 용량 병목 없이 참고자료화됩니다.
                        </p>
                    </div>
                </div>

                <!-- 8대 분야 탭 바 -->
                <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px;" class="no-print">
                    ${tabsHtml}
                </div>

                <!-- [하이브리드 채널 1] 외부 협력업체 전용 1회용 보안 업로드 주소(URL) 발급 배너 -->
                <div style="background:linear-gradient(90deg, #eff6ff 0%, #f0f9ff 100%); border:1.5px solid #93c5fd; border-radius:12px; padding:12px 16px; margin-bottom:16px; display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;" class="no-print">
                    <div>
                        <div style="font-size:12.5px; font-weight:800; color:#1e3a8a; margin-bottom:2px;">
                            🔗 외부 협력업체 배포용 1회용 보안 업로드 전용 주소(URL) 발급 — <span style="color:#0066cc;">[${cur.discipline_name}]</span>
                        </div>
                        <div style="font-size:11.5px; color:#475569;">
                            사내 J-HUB 포털 본체(기밀 DB) 접근 권한은 철저히 차단한 채, 해당 협력업체가 카톡·이메일로 전달받은 전용 주소에서 대용량 보고서와 기준값을 직접 올리고 자사 물량산출서를 즉시 받아가는 외부 게이트웨이입니다.
                        </div>
                        <div id="sr-partner-upload-link-display" style="margin-top:6px; ${savedLinkInfo ? 'display:flex;' : 'display:none;'} align-items:center; gap:8px; flex-wrap:wrap;">
                            <input type="text" id="sr-partner-generated-url-input" readonly value="${savedLinkInfo ? savedLinkInfo.full_url : ''}"
                                   style="width:360px; max-width:100%; height:30px; border:1.5px solid #0284c7; border-radius:6px; padding:0 10px; font-size:11.5px; font-weight:800; color:#0369a1; background:#ffffff;">
                            <button type="button" onclick="copyPartnerUploadUrl()"
                                    style="height:30px; padding:0 12px; border-radius:6px; background:#0284c7; color:#ffffff; border:none; font-size:11px; font-weight:800; cursor:pointer;">
                                📋 주소 복사 (카톡·메일 발송용)
                            </button>
                            <a id="sr-partner-generated-url-open" href="${savedLinkInfo ? savedLinkInfo.upload_path : '#'}" target="_blank"
                               style="height:30px; line-height:30px; padding:0 12px; border-radius:6px; background:#ffffff; color:#0284c7; border:1px solid #0284c7; font-size:11px; font-weight:800; text-decoration:none;">
                                🌐 협력업체 전용 업로드 화면 열기 ↗
                            </a>
                        </div>
                    </div>
                    <button type="button" onclick="createPartnerUploadLink('${cur.discipline_id}', '${cur.discipline_name}', '${cur.param_key}', '${cur.param_label}', ${Number(cur.param_value) || 1.5})"
                            style="height:36px; padding:0 16px; border-radius:999px; background:#1e3a8a; color:#ffffff; border:none; font-size:12px; font-weight:800; cursor:pointer; white-space:nowrap;">
                        🔗 [${cur.discipline_name}] 전용 업로드 URL 즉시 발급
                    </button>
                </div>

                <!-- 선택된 분야의 GIVE(기준·자료 업로드) ↔ TAKE(자동 역산 물량 & 타 분야 통합 데이터 언락) 양방향 스튜디오 -->
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(340px, 1fr)); gap:14px; margin-bottom:16px;">
                    <!-- [좌측: GIVE] 협력업체 결정 기준 및 근거자료 업로드 창 -->
                    <div style="background:#ffffff; border:1.5px solid #93c5fd; border-top:4px solid #0066cc; border-radius:14px; padding:16px 18px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                            <span style="background:#0066cc; color:#ffffff; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">
                                📤 GIVE · [${cur.discipline_name}] 결정 기준 및 사업별 참고보고서 직접 등록
                            </span>
                            <span style="font-size:11px; color:#64748b; font-weight:700;">최근 반영: ${cur.updated_at}</span>
                        </div>
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:8px;">
                            <div>
                                <label style="display:block; font-size:11px; font-weight:700; color:#334155; margin-bottom:3px;">협력업체명</label>
                                <input type="text" id="sr-partner-comp-input" value="${cur.company_name}"
                                       style="width:100%; height:34px; border:1px solid #cbd5e1; border-radius:8px; padding:0 10px; font-size:12px; font-weight:700; box-sizing:border-box;">
                            </div>
                            <div>
                                <label style="display:block; font-size:11px; font-weight:700; color:#334155; margin-bottom:3px;">담당 기술사·전문가</label>
                                <input type="text" id="sr-partner-exp-input" value="${cur.expert_name}"
                                       style="width:100%; height:34px; border:1px solid #cbd5e1; border-radius:8px; padding:0 10px; font-size:12px; box-sizing:border-box;">
                            </div>
                        </div>
                        <div style="display:grid; grid-template-columns:1.3fr 1fr; gap:8px; margin-bottom:8px;">
                            <div>
                                <label style="display:block; font-size:11px; font-weight:800; color:#0066cc; margin-bottom:3px;">핵심 조율 변수 (${cur.param_label})</label>
                                <input type="number" id="sr-partner-val-input" value="${cur.param_value}" step="0.05"
                                       style="width:100%; height:34px; border:1.5px solid #0066cc; border-radius:8px; padding:0 10px; font-size:13px; font-weight:800; color:#0066cc; box-sizing:border-box;">
                            </div>
                            <div>
                                <label style="display:block; font-size:11px; font-weight:700; color:#334155; margin-bottom:3px;">근거 보고서명 (PDF/도면/내역)</label>
                                <input type="text" id="sr-partner-file-input" value="${cur.attachment_name}"
                                       style="width:100%; height:34px; border:1px solid #cbd5e1; border-radius:8px; padding:0 10px; font-size:11.5px; box-sizing:border-box;">
                            </div>
                        </div>
                        <!-- [듀얼 트랙 대용량 처리] 파일 직접 첨부(청크 분할) + 외부 클라우드 링크 -->
                        <div style="background:#f8fafc; border:1px dashed #93c5fd; border-radius:10px; padding:9px 11px; margin-bottom:8px;" class="no-print">
                            <div style="font-size:11px; font-weight:800; color:#0369a1; margin-bottom:5px;">
                                📦 대용량 분야별 보고서 첨부 (자동 분할 스트리밍) 또는 클라우드 대용량 링크(구글드라이브·네이버MYBOX)
                            </div>
                            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                                <input type="file" id="sr-partner-direct-file" accept=".pdf,.xlsx,.xls,.pptx,.docx,.zip,.dwg,.hwp"
                                       onchange="onPartnerDirectFileSelected(this)"
                                       style="font-size:11px; color:#334155; width:100%;">
                                <input type="url" id="sr-partner-cloud-url" placeholder="대용량(100MB~2GB+) 외부 클라우드 공유 URL"
                                       style="width:100%; height:28px; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px; font-size:11px; box-sizing:border-box;">
                            </div>
                        </div>
                        <div style="margin-bottom:10px;">
                            <label style="display:block; font-size:11px; font-weight:700; color:#334155; margin-bottom:3px;">분야별 결정 기준 및 보고서 핵심 요약 (전사 지식DB 0.1초 경량 인덱싱)</label>
                            <textarea id="sr-partner-summary-input" rows="2"
                                      style="width:100%; border:1px solid #cbd5e1; border-radius:8px; padding:8px 10px; font-size:12px; color:#0f172a; box-sizing:border-box; resize:vertical;">${cur.criteria_summary}</textarea>
                        </div>
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span id="sr-partner-submit-msg" style="font-size:11.5px; font-weight:800; color:#15803d;">
                                💡 등록 즉시 5단계 깔때기 · 건축개요 · 참고보고서 DB에 동시 반영됩니다.
                            </span>
                            <button type="button" onclick="submitPartnerDisciplineCriteria('${cur.discipline_id}', '${cur.param_key}')"
                                    style="height:36px; padding:0 16px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:12px; font-weight:800; cursor:pointer;">
                                📤 기준·보고서 등록 & 전체 건축개요 즉시 조율 ↗
                            </button>
                        </div>
                    </div>

                    <!-- [우측: TAKE] 협력업체가 즉시 얻어가는 자동 역산 물량·용역비 & 타 분야 확정 데이터 패키지 -->
                    <div style="background:#ffffff; border:1.5px solid #86efac; border-top:4px solid #15803d; border-radius:14px; padding:16px 18px; display:flex; flex-direction:column; justify-content:space-between;">
                        <div>
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                                <span style="background:#15803d; color:#ffffff; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">
                                    🎁 TAKE · 자료 등록 협력업체 전용 언락(Unlocked) 데이터 리워드
                                </span>
                                <span style="font-size:11px; font-weight:800; color:#15803d;">🔓 전 분야 통합 데이터 열람권 활성</span>
                            </div>
                            <div style="font-size:13.5px; font-weight:800; color:#0f172a; margin-bottom:8px;">
                                ${tp.take_title || ''}
                            </div>
                            <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:10px; padding:10px 14px; margin-bottom:10px;">
                                <div style="font-size:11.5px; font-weight:800; color:#166534; margin-bottom:6px;">
                                    📊 최신 건축개요 기반 귀사 공종 자동 역산 설계물량 · 예상 용역/공사비:
                                </div>
                                <ul style="margin:0; padding-left:16px; list-style:none;">
                                    ${autoQuantitiesHtml}
                                </ul>
                            </div>
                            <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:8px 12px; font-size:11.5px; color:#334155; margin-bottom:10px;">
                                🔗 <strong>타 분야 확정 기준 연동 현황:</strong> ${tp.cross_discipline_shared || ''}
                            </div>
                            <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; padding:10px 14px;">
                                <div style="font-size:11.5px; font-weight:800; color:#1e3a8a; margin-bottom:5px;">
                                    🏛️ [심의도서 연동] ${(cur.deliberation_action_checklist && cur.deliberation_action_checklist.dept_name) || '서울시·자치구 소관부서'} 사전 조치계획 체크리스트:
                                </div>
                                <ul style="margin:0; padding-left:16px; font-size:11.5px; color:#1e293b; line-height:1.45;">
                                    ${((cur.deliberation_action_checklist && cur.deliberation_action_checklist.checklist) || []).map(item => `<li style="margin-bottom:3px; font-weight:700;">${item}</li>`).join('')}
                                </ul>
                            </div>
                        </div>
                        <div style="margin-top:10px; display:flex; justify-content:flex-end; gap:8px;" class="no-print">
                            <a href="/knowledge" target="_blank" class="sr-canva-white-pill" style="height:32px; padding:0 12px; font-size:11.5px; text-decoration:none;">
                                📚 전분야 누적 기준서·보고서 DB(/knowledge) 열람 ↗
                            </a>
                        </div>
                    </div>
                </div>

                <!-- [신규] 3차원 자동 태깅(사업방식 × 전문분야 × 핵심지표) 분야별 사업 참고보고서 아카이브 -->
                <div style="background:#f8fafc; border:1.5px solid #bae6fd; border-radius:14px; padding:14px 16px; margin-bottom:16px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                        <div>
                            <span style="background:#0284c7; color:#ffffff; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px; margin-right:6px;">
                                📚 Dual-Track 아카이브
                            </span>
                            <strong style="font-size:13.5px; color:#0f172a;">
                                [${cur.discipline_name}] 사업별 실전 참고 보고서 · 심의도서 아카이브 (${refReports.length}건)
                            </strong>
                        </div>
                        <span style="font-size:11.5px; color:#0369a1; font-weight:700;">
                            💡 대용량 원본은 클라우드 스토리지에 격리 보관하고, 핵심 요약·지표만 0.1초 경량 카드로 즉시 비교·적용합니다.
                        </span>
                    </div>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:10px;">
                        ${refReportsHtml || '<div style="font-size:12px; color:#64748b; padding:10px;">등록된 분야별 참고 보고서가 없습니다. 위 업로드 창 또는 전용 URL을 통해 등록해 주세요.</div>'}
                    </div>
                </div>

                <!-- 8대 전분야 통합 결정기준 매트릭스 현황표 -->
                <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; padding:12px 14px;">
                    <div style="font-size:12.5px; font-weight:800; color:#0f172a; margin-bottom:8px;">
                        📋 8대 건축 전분야 협력업체 통합 결정 기준 · 업로드 자료 현황 (행을 클릭하면 해당 공종 조율창 및 참고보고서 아카이브로 전환됩니다)
                    </div>
                    <div style="overflow-x:auto;">
                        <table style="width:100%; border-collapse:collapse; font-size:11.5px;">
                            <thead>
                                <tr style="background:#f1f5f9; color:#334155; font-weight:800; border-bottom:1.5px solid #cbd5e1;">
                                    <th style="padding:7px 10px; text-align:left;">분야 (공종)</th>
                                    <th style="padding:7px 10px; text-align:left;">참여 협력업체 (전문가)</th>
                                    <th style="padding:7px 10px; text-align:left;">핵심 결정 기준값 (건축개요 연동)</th>
                                    <th style="padding:7px 10px; text-align:left;">업로드 근거자료</th>
                                    <th style="padding:7px 10px; text-align:left;">누적 참고보고서</th>
                                    <th style="padding:7px 10px; text-align:left;">상호 활용 상태</th>
                                </tr>
                            </thead>
                            <tbody>${allSummaryRowsHtml}</tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;
    }

    function onPartnerDirectFileSelected(inputEl) {
        if (!inputEl || !inputEl.files || !inputEl.files[0]) return;
        const f = inputEl.files[0];
        const fileNameInput = document.getElementById('sr-partner-file-input');
        if (fileNameInput) {
            fileNameInput.value = f.name;
        }
        const msgEl = document.getElementById('sr-partner-submit-msg');
        const sizeMb = (f.size / (1024 * 1024)).toFixed(2);
        if (msgEl) {
            msgEl.innerHTML = `📦 <strong>${f.name}</strong> (${sizeMb}MB) 선택됨 — 등록 버튼 클릭 시 듀얼트랙(경량 인덱스 + 대용량 스트리밍)으로 아카이빙됩니다.`;
        }
    }

    async function createPartnerUploadLink(disciplineId, disciplineName, paramKey, paramLabel, defaultVal) {
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();
        const vc = (_lastDerivedConclusionData && _lastDerivedConclusionData.verified_conclusion) || {};
        try {
            const resp = await fetch('/api/scale-review/create-partner-upload-link', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    discipline_id: disciplineId,
                    discipline_name: disciplineName,
                    project_name: ss.address || '진양 스마트 정비사업 프로젝트',
                    address: ss.address || '',
                    biz_method: vc.title || '역세권 장기전세주택(시프트)',
                    param_key: paramKey,
                    param_label: paramLabel,
                    default_param_value: defaultVal
                })
            });
            const data = await resp.json();
            if (data && data.success) {
                const rawUrl = String(data.upload_url || '');
                const fullUrl = rawUrl.startsWith('http') ? rawUrl : (window.location.origin + rawUrl);
                const relPath = `/partner-upload/${data.token}`;
                window._partnerUploadLinksMap = window._partnerUploadLinksMap || {};
                window._partnerUploadLinksMap[disciplineId] = {
                    full_url: fullUrl,
                    upload_path: relPath,
                    token: data.token
                };
                const wrap = document.getElementById('sr-partner-upload-link-display');
                const input = document.getElementById('sr-partner-generated-url-input');
                const openBtn = document.getElementById('sr-partner-generated-url-open');
                if (wrap) wrap.style.display = 'flex';
                if (input) input.value = fullUrl;
                if (openBtn) openBtn.href = relPath;
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(fullUrl).catch(() => {});
                }
            }
        } catch (err) {
            alert('업로드 링크 발급 중 오류가 발생했습니다: ' + err.message);
        }
    }

    function copyPartnerUploadUrl() {
        const input = document.getElementById('sr-partner-generated-url-input');
        if (!input || !input.value) return;
        input.select();
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(input.value).then(() => {
                alert('협력업체 전용 보안 업로드 주소가 클립보드에 복사되었습니다.\n카카오톡이나 이메일로 협력업체 담당자에게 전달해 주세요:\n\n' + input.value);
            }).catch(() => {
                document.execCommand('copy');
            });
        } else {
            document.execCommand('copy');
        }
    }

    async function applyDisciplineReportMetric(disciplineId, paramKey, metricVal, reportTitle) {
        const valInput = document.getElementById('sr-partner-val-input');
        if (valInput && !isNaN(metricVal)) {
            valInput.value = metricVal;
        }
        const fileInput = document.getElementById('sr-partner-file-input');
        if (fileInput && reportTitle) {
            fileInput.value = reportTitle + '.pdf';
        }
        await submitPartnerDisciplineCriteria(disciplineId, paramKey);
    }

    async function submitPartnerDisciplineCriteria(disciplineId, paramKey) {
        const compEl = document.getElementById('sr-partner-comp-input');
        const expEl = document.getElementById('sr-partner-exp-input');
        const valEl = document.getElementById('sr-partner-val-input');
        const fileEl = document.getElementById('sr-partner-file-input');
        const sumEl = document.getElementById('sr-partner-summary-input');
        const directFileEl = document.getElementById('sr-partner-direct-file');
        const cloudUrlEl = document.getElementById('sr-partner-cloud-url');
        const msgEl = document.getElementById('sr-partner-submit-msg');

        const company_name = (compEl ? compEl.value : '').trim();
        const expert_name = (expEl ? expEl.value : '').trim();
        const param_value = parseFloat(valEl ? valEl.value : '1.5');
        const attachment_name = (fileEl ? fileEl.value : '').trim();
        const criteria_summary = (sumEl ? sumEl.value : '').trim();
        const external_cloud_url = (cloudUrlEl ? cloudUrlEl.value : '').trim();
        const selectedFile = (directFileEl && directFileEl.files && directFileEl.files[0]) ? directFileEl.files[0] : null;
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();
        const vc = (_lastDerivedConclusionData && _lastDerivedConclusionData.verified_conclusion) || {};

        if (!isNaN(param_value) && paramKey) {
            window._masterFunnelParams = window._masterFunnelParams || {};
            window._masterFunnelParams[paramKey] = param_value;
        }

        try {
            // 파일이 선택되었거나 외부 클라우드 링크가 입력된 경우 듀얼트랙 보고서 아카이브 API도 함께 호출
            if (selectedFile || external_cloud_url) {
                const fileSizeMb = selectedFile ? Number((selectedFile.size / (1024 * 1024)).toFixed(2)) : 45.0;
                await fetch('/api/partner-upload/INTERNAL/submit', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        discipline_id: disciplineId,
                        project_name: ss.address || '본 사업지',
                        biz_method: vc.title || '정비사업',
                        company_name,
                        expert_name,
                        report_title: attachment_name.replace(/\.[^/.]+$/, '') || `${company_name} 분야별 검토보고서`,
                        file_name: selectedFile ? selectedFile.name : (attachment_name || 'report.pdf'),
                        file_size_mb: fileSizeMb,
                        external_cloud_url,
                        param_key: paramKey,
                        key_metric_label: paramKey,
                        key_metric_value: param_value,
                        executive_summary: criteria_summary
                    })
                });
            }

            const resp = await fetch('/api/scale-review/submit-partner-criteria', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    discipline_id: disciplineId,
                    company_name,
                    expert_name,
                    param_key: paramKey,
                    param_value,
                    attachment_name: selectedFile ? selectedFile.name : attachment_name,
                    criteria_summary,
                    address: ss.address
                })
            });
            const resData = await resp.json();
            if (resData && resData.success) {
                if (msgEl) msgEl.innerHTML = resData.message;
                await refreshConclusionAndLayerVerification();
            }
        } catch (err) {
            if (msgEl) msgEl.textContent = '⚠️ 등록 오류: ' + err.message;
        }
    }

    function renderMasterDecisionFunnelBoard(mdf, vc) {
        const box = document.getElementById('sr-master-funnel-building-outline-box');
        if (!box || !mdf) return;

        const f1 = mdf.funnel_1_comparison || [];
        const f2 = mdf.funnel_2_feasibility || {};
        const f3 = mdf.funnel_3_unit_mix || {};
        const f4 = mdf.funnel_4_facilities || {};
        const f5 = mdf.funnel_5_building_outline || {};

        // Funnel 1 Rows
        const f1RowsHtml = f1.map(r => `
            <tr style="background:${r.is_selected ? '#eff6ff' : '#ffffff'}; font-weight:${r.is_selected ? '800' : '500'}; border-bottom:1px solid #e2e8f0;">
                <td style="padding:8px 10px; color:${r.is_selected ? '#0066cc' : '#1e293b'};">${r.is_selected ? '✅ ' : ''}${r.title}</td>
                <td style="padding:8px 10px; text-align:right;">${Number(r.base_far).toFixed(0)}% ➔ <strong style="color:#0066cc;">${Number(r.target_far).toFixed(1)}%</strong> (+${Number(r.far_gain).toFixed(0)}%p)</td>
                <td style="padding:8px 10px; text-align:right;">${Number(r.total_units).toLocaleString()}세대</td>
                <td style="padding:8px 10px; text-align:right; color:#15803d; font-weight:700;">조합 ${r.union_units} + 일반 ${r.general_sale_units} (${Number(r.sale_share_pct).toFixed(1)}%)</td>
                <td style="padding:8px 10px; text-align:right; color:#64748b;">${r.rental_units}세대</td>
                <td style="padding:8px 10px; font-size:11px; color:#334155;">${r.why_favorable}</td>
            </tr>
        `).join('');

        // Funnel 2 4x4 Sensitivity Matrix Rows
        const f2MatrixHtml = (f2.matrix_rows && f2.matrix_rows.length > 0) ? (f2.matrix_rows || []).map(row => {
            const cellsHtml = (row.cells || []).map(cell => {
                const isBase = (cell.const_esc_pct === 0 && cell.sale_esc_pct === 0);
                const isSweet = (cell.const_esc_pct === 15 && cell.sale_esc_pct === 15);
                const bg = cell.status === 'SAFE' ? '#f0fdf4' : (cell.status === 'STABLE' ? '#fefce8' : '#fef2f2');
                const col = cell.status === 'SAFE' ? '#166534' : (cell.status === 'STABLE' ? '#854d0e' : '#991b1b');
                const border = (isBase || isSweet) ? '2px solid #0284c7' : '1px solid #e2e8f0';
                return `
                    <td style="padding:8px 10px; text-align:center; background:${bg}; color:${col}; border:${border}; border-radius:6px;">
                        <div style="font-size:13.5px; font-weight:800;">${Number(cell.proportionality_rate).toFixed(1)}%</div>
                        <div style="font-size:10px; color:#64748b;">수입 ${Number(cell.total_revenue_uk).toLocaleString()}억 / 사업비 ${Number(cell.total_cost_uk).toLocaleString()}억</div>
                    </td>
                `;
            }).join('');
            return `
                <tr>
                    <td style="padding:8px 10px; font-weight:800; color:#0f172a; background:#f8fafc; border:1px solid #e2e8f0;">
                        공사비 +${row.const_esc_pct}% 상승<br>
                        <span style="font-size:10.5px; color:#64748b; font-weight:600;">(평당 ${Number(row.const_cost_py).toLocaleString()}만원)</span>
                    </td>
                    ${cellsHtml}
                </tr>
            `;
        }).join('') : `
            <tr>
                <td colspan="5" style="padding:16px; text-align:center; background:#fffbeb; color:#92400e; font-size:12px; font-weight:800; border:1px dashed #f59e0b; border-radius:8px;">
                    📋 주변 평당 분양가 및 평당 공사비가 아직 입력되지 않아 임의 추정 비례율 표출을 차단했습니다.<br>
                    상단 <strong>『📋 미확인 정보 요청 리스트』</strong> 또는 우측 상단 입력칸에 분양가·공사비를 입력하시면 4×4 비례율 스트레스 매트릭스가 즉시 산출됩니다.
                </td>
            </tr>
        `;

        // Funnel 3 Unit Mix Rows (인라인 편집 및 커스텀 평형 추가/삭제 연동 + 상단 KPI 독 단일화 브릿지)
        window._currentUnitMixSchedule = JSON.parse(JSON.stringify(f3.unit_mix_schedule || []));
        if (f3.total_units > 0) {
            const kpiHh = document.getElementById('kpi-households');
            const kpiFar = document.getElementById('kpi-far');
            const kpiProp = document.getElementById('kpi-prop');
            const selSum = document.getElementById('jy-brief-selected-summary');
            if (kpiHh) kpiHh.textContent = Number(f3.total_units).toLocaleString() + '세대';
            if (kpiFar && f5.verified_far_pct) kpiFar.textContent = Number(f5.verified_far_pct).toFixed(1) + ' %';
            if (kpiProp && f2.base_proportionality_rate !== null && f2.base_proportionality_rate !== undefined) {
                kpiProp.textContent = Number(f2.base_proportionality_rate).toFixed(1) + '%';
            }
            if (selSum) {
                const saleCnt = (Number(f3.union_assigned_units) || 0) + (Number(f3.general_sale_units) || 0);
                selSum.innerHTML = '현재 확정 기준: 계획용적률 <strong>' + Number(f5.verified_far_pct || 250).toFixed(1) + '%</strong> · 총 <strong>' + Number(f3.total_units).toLocaleString() + '세대</strong> (조합원 ' + Number(f3.union_assigned_units || 0).toLocaleString() + ' / 일반분양 ' + Number(f3.general_sale_units || 0).toLocaleString() + ' / 공공임대 ' + Number(f3.rental_units || 0).toLocaleString() + '세대 · 주차 ' + Number(f4.total_parking_count || 0).toLocaleString() + '대)';
            }
        }
        const f3RowsHtml = window._currentUnitMixSchedule.map((u, idx) => `
            <tr style="border-bottom:1px solid #e2e8f0; background:${u.unit_type.includes('84') ? '#fefce8' : '#ffffff'};">
                <td style="padding:6px 10px; font-weight:800; color:#0f172a;">
                    <span style="display:inline-block; max-width:130px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${u.unit_type}">${u.unit_type}</span>
                    ${u.is_custom ? '<span style="font-size:10px; padding:1px 5px; border-radius:4px; background:#eff6ff; color:#0066cc; margin-left:4px; font-weight:700;">커스텀</span>' : ''}
                </td>
                <td style="padding:6px 10px; text-align:right;">
                    <input type="number" value="${u.price_py !== null && u.price_py !== undefined ? u.price_py : ''}" placeholder="시세입력" step="50"
                           onchange="updateUnitMixCell(${idx}, 'price_py', this.value)"
                           style="width:78px; height:26px; text-align:right; border:1px solid #cbd5e1; border-radius:6px; padding:0 4px; font-size:11.5px; font-weight:700; color:#0369a1;">
                    <span style="font-size:11px; color:#64748b;">만</span>
                </td>
                <td style="padding:6px 10px; text-align:right;">
                    <input type="number" value="${u.union_units || 0}" step="1" min="0"
                           onchange="updateUnitMixCell(${idx}, 'union_units', this.value)"
                           style="width:52px; height:26px; text-align:right; border:1px solid #cbd5e1; border-radius:6px; padding:0 4px; font-size:11.5px; font-weight:700;">
                    <span style="font-size:11px; color:#64748b;">세대</span>
                </td>
                <td style="padding:6px 10px; text-align:right;">
                    <input type="number" value="${u.general_units || 0}" step="1" min="0"
                           onchange="updateUnitMixCell(${idx}, 'general_units', this.value)"
                           style="width:52px; height:26px; text-align:right; border:1px solid #bbf7d0; background:#f0fdf4; border-radius:6px; padding:0 4px; font-size:11.5px; font-weight:800; color:#15803d;">
                    <span style="font-size:11px; color:#15803d;">세대</span>
                </td>
                <td style="padding:6px 10px; text-align:right;">
                    <input type="number" value="${u.rental_units || 0}" step="1" min="0"
                           onchange="updateUnitMixCell(${idx}, 'rental_units', this.value)"
                           style="width:48px; height:26px; text-align:right; border:1px solid #cbd5e1; border-radius:6px; padding:0 4px; font-size:11.5px; font-weight:700; color:#64748b;">
                    <span style="font-size:11px; color:#64748b;">세대</span>
                </td>
                <td style="padding:6px 10px; text-align:right; font-weight:800; color:#0066cc;">
                    ${u.subtotal}세대 <span style="font-size:11px; color:#64748b; font-weight:600;">(${Number(u.ratio_pct).toFixed(1)}%)</span>
                </td>
                <td style="padding:6px 10px; font-size:11px; color:#475569;">${u.strategy_note || '-'}</td>
                <td style="padding:6px 10px; text-align:center;">
                    <button type="button" onclick="removeUnitMixRow(${idx})" title="이 평형대 삭제"
                            style="border:none; background:transparent; color:#ef4444; font-size:11.5px; font-weight:700; cursor:pointer; padding:2px 4px; border-radius:4px;">
                        삭제
                    </button>
                </td>
            </tr>
        `).join('');

        // Funnel 5 Facility Breakdown Rows
        const f5RowsHtml = (f5.facility_breakdown || []).map(fb => `
            <tr style="border-bottom:1px solid #e2e8f0;">
                <td style="padding:8px 10px; font-weight:800; color:#0f172a;">${fb.facility}</td>
                <td style="padding:8px 10px; text-align:right; font-weight:700; color:#1d4ed8;">${Number(fb.ground_sqm).toLocaleString()} ㎡</td>
                <td style="padding:8px 10px; text-align:right; font-weight:700; color:#475569;">${Number(fb.underground_sqm).toLocaleString()} ㎡</td>
                <td style="padding:8px 10px; text-align:right; font-weight:800; color:#0f172a;">${Number(fb.total_sqm).toLocaleString()} ㎡ (${Number(fb.total_py).toLocaleString()}평)</td>
                <td style="padding:8px 10px; text-align:right; font-weight:700;">${Number(fb.share_pct).toFixed(1)}%</td>
                <td style="padding:8px 10px; font-size:11px; color:#15803d; font-weight:700;">${fb.note}</td>
            </tr>
        `).join('');

        box.innerHTML = `
            <div style="background:linear-gradient(180deg, #f8fafc 0%, #ffffff 100%); border:2px solid #0f172a; border-radius:18px; padding:22px 24px; box-shadow:0 8px 26px rgba(15,23,42,0.08);">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap; margin-bottom:16px;">
                    <div>
                        <div style="display:inline-flex; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap;">
                            <span style="background:#0f172a; color:#ffffff; font-size:11.5px; font-weight:800; padding:4px 12px; border-radius:999px;">
                                🏗️ STEP 04 정밀 조율 · 5단계 계층형 마스터 의사결정 깔때기 (비례율 매트릭스 · 전용평형대 추가/배분 · 주차/상가 조율 ➔ 최종 건축개요)
                            </span>
                            <span style="background:#dcfce7; color:#166534; font-size:11.5px; font-weight:800; padding:4px 10px; border-radius:999px;">
                                변수 단계별 확정(Lock-in) 수렴 완료
                            </span>
                        </div>
                        <h4 style="font-size:17.5px; font-weight:800; color:#0f172a; margin:0 0 4px 0;">
                            ① 사업방식·용적률 체계 ➔ ② 공사비/분양가(+10/15/20%) 비례율 매트릭스 ➔ ③ 조합원·주변시세 평형배분 ➔ ④ 주차·커뮤니티·근생 지상/지하 비율 ➔ ⑤ 최종 건축개요
                        </h4>
                        <p style="font-size:12.5px; color:#475569; margin:0;">
                            수많은 변수를 한 번에 곱하지 않고, 앞 단계의 최적 결론을 고정(Lock-in)하며 내려가는 5단계 의사결정 깔때기를 통해 <strong>가장 수익성이 높고 실현 가능한 단 하나의 최종 건축개요</strong>를 완성합니다.
                        </p>
                    </div>
                </div>

                <!-- [FUNNEL 1] 사업방식별 종상향 용적률 체계 및 분양 vs 임대 비교 -->
                <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; padding:14px 16px; margin-bottom:14px;">
                    <div style="font-size:13px; font-weight:800; color:#0f172a; margin-bottom:8px;">
                        🏛️ [Funnel 1] 왜 이 사업방식이 가장 유리한가? — 종상향 용적률 체계 및 일반분양 vs 임대 세대수 비교
                    </div>
                    <div style="overflow-x:auto;">
                        <table style="width:100%; border-collapse:collapse; font-size:12px;">
                            <thead>
                                <tr style="background:#f1f5f9; color:#334155; font-weight:800; border-bottom:1.5px solid #cbd5e1;">
                                    <th style="padding:8px 10px; text-align:left;">사업방식 방향</th>
                                    <th style="padding:8px 10px; text-align:right;">용적률 체계 (기준➔상한)</th>
                                    <th style="padding:8px 10px; text-align:right;">총 건립세대</th>
                                    <th style="padding:8px 10px; text-align:right;">분양세대 (조합+일반분양률)</th>
                                    <th style="padding:8px 10px; text-align:right;">임대세대</th>
                                    <th style="padding:8px 10px; text-align:left;">유리한 핵심 이유</th>
                                </tr>
                            </thead>
                            <tbody>${f1RowsHtml}</tbody>
                        </table>
                    </div>
                </div>

                <!-- [FUNNEL 2] 높이·지하층·임대 반영 및 향후 분양가/공사비(+10%·+15%·+20%) 4x4 비례율 매트릭스 -->
                <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; padding:14px 16px; margin-bottom:14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                        <div style="font-size:13px; font-weight:800; color:#0f172a;">
                            📈 [Funnel 2] 층수·지하층·임대 할증 반영 & 향후 분양가·공사비 상승(+10% · +15% · +20%) 4×4 비례율 스트레스 매트릭스
                        </div>
                        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;" class="no-print">
                            <label style="font-size:11.5px; font-weight:700; color:#334155;">
                                기준 일반분양가(만원/평):
                                <input type="number" value="${f2.base_sale_price_py !== null && f2.base_sale_price_py !== undefined ? f2.base_sale_price_py : ''}" placeholder="미입력" step="50"
                                       onchange="updateMasterFunnelParam('base_sale_price_py', this.value)"
                                       style="width:76px; height:28px; border:1px solid #94a3b8; border-radius:6px; padding:0 6px; font-weight:800; color:#0066cc;">
                            </label>
                            <label style="font-size:11.5px; font-weight:700; color:#334155;">
                                기준 평당공사비(만원/평):
                                <input type="number" value="${f2.base_const_cost_py !== null && f2.base_const_cost_py !== undefined ? f2.base_const_cost_py : ''}" placeholder="미입력" step="20"
                                       onchange="updateMasterFunnelParam('base_const_cost_py', this.value)"
                                       style="width:70px; height:28px; border:1px solid #94a3b8; border-radius:6px; padding:0 6px; font-weight:800; color:#be123c;">
                            </label>
                        </div>
                    </div>
                    <div style="font-size:11.5px; color:#0369a1; background:#f0f9ff; border:1px solid #bae6fd; border-radius:8px; padding:8px 12px; margin-bottom:10px; font-weight:700;">
                        💡 ${f2.sweet_spot_verdict || ''} ${f2.effective_const_cost_py !== null && f2.effective_const_cost_py !== undefined ? `(기술할증 반영 실효 공사비: 평당 ${Number(f2.effective_const_cost_py).toLocaleString()}만원)` : '(실효 공사비: 분양가·공사비 입력 대기)'}
                    </div>
                    <div style="overflow-x:auto;">
                        <table style="width:100%; border-collapse:separate; border-spacing:4px; font-size:12px;">
                            <thead>
                                <tr style="background:#0f172a; color:#ffffff; font-weight:800;">
                                    <th style="padding:8px 10px; border-radius:6px;">공사비 변동 \\ 분양가 변동</th>
                                    <th style="padding:8px 10px; border-radius:6px;">현행 분양가 (0%)</th>
                                    <th style="padding:8px 10px; border-radius:6px;">분양가 +10% 상승</th>
                                    <th style="padding:8px 10px; border-radius:6px;">분양가 +15% 상승 ★</th>
                                    <th style="padding:8px 10px; border-radius:6px;">분양가 +20% 상승</th>
                                </tr>
                            </thead>
                            <tbody>${f2MatrixHtml}</tbody>
                        </table>
                    </div>
                </div>

                <!-- [FUNNEL 3] 주변 단지 평형대별 분양가 조사 × 조합원 종전평형 기반 세대수 배분 -->
                <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; padding:14px 16px; margin-bottom:14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                        <div style="font-size:13px; font-weight:800; color:#0f172a;">
                            🏘️ [Funnel 3] 주변 단지 평형별 분양가 시세 × 조합원 종전평형 구성비 기반 최적 평형대 배분
                        </div>
                        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;" class="no-print">
                            <label style="font-size:11.5px; font-weight:700; color:#334155;">
                                조합원 수(명):
                                <input type="number" value="${f3.union_member_count}" step="5"
                                       onchange="updateMasterFunnelParam('union_member_count', this.value)"
                                       style="width:64px; height:28px; border:1px solid #94a3b8; border-radius:6px; padding:0 6px; font-weight:800; color:#0f172a;">
                            </label>
                            <label style="font-size:11.5px; font-weight:700; color:#334155;">
                                종전 소형(59↓) 비율(%):
                                <input type="number" value="${f3.union_small_pct}" step="5"
                                       onchange="updateMasterFunnelParam('union_small_pct', this.value)"
                                       style="width:58px; height:28px; border:1px solid #94a3b8; border-radius:6px; padding:0 6px; font-weight:800;">
                            </label>
                            <label style="font-size:11.5px; font-weight:700; color:#334155;">
                                종전 중형(74·84) 비율(%):
                                <input type="number" value="${f3.union_mid_pct}" step="5"
                                       onchange="updateMasterFunnelParam('union_mid_pct', this.value)"
                                       style="width:58px; height:28px; border:1px solid #94a3b8; border-radius:6px; padding:0 6px; font-weight:800;">
                            </label>
                            <span style="font-size:11px; color:#64748b; font-weight:700;">(종전 대형: ${Number(f3.union_large_pct).toFixed(0)}%)</span>
                        </div>
                    </div>
                    <div style="overflow-x:auto;">
                        <table style="width:100%; border-collapse:collapse; font-size:12px;">
                            <thead>
                                <tr style="background:#f1f5f9; color:#334155; font-weight:800; border-bottom:1.5px solid #cbd5e1;">
                                    <th style="padding:8px 10px; text-align:left;">전용 평형대</th>
                                    <th style="padding:8px 10px; text-align:right;">주변 단지 평당시세</th>
                                    <th style="padding:8px 10px; text-align:right;">조합원 배정(1순위)</th>
                                    <th style="padding:8px 10px; text-align:right;">일반분양 배정(수익극대화)</th>
                                    <th style="padding:8px 10px; text-align:right;">공공임대 배정</th>
                                    <th style="padding:8px 10px; text-align:right;">합계 세대수 (비율)</th>
                                    <th style="padding:8px 10px; text-align:left;">평형 배분 전략</th>
                                    <th style="padding:8px 10px; text-align:center; width:52px;" class="no-print">관리</th>
                                </tr>
                            </thead>
                            <tbody>${f3RowsHtml}</tbody>
                            <tfoot>
                                <tr style="background:#f8fafc; font-weight:800; border-top:2px solid #0f172a; border-bottom:1px solid #cbd5e1;">
                                    <td style="padding:8px 10px; color:#0f172a;">총계 (건립 세대수)</td>
                                    <td style="padding:8px 10px; text-align:right; color:#64748b; font-size:11px;">평균 시세 연동</td>
                                    <td style="padding:8px 10px; text-align:right; color:#0f172a;">${Number(f3.union_assigned_units || 0).toLocaleString()} 세대</td>
                                    <td style="padding:8px 10px; text-align:right; color:#15803d;">${Number(f3.general_sale_units || 0).toLocaleString()} 세대</td>
                                    <td style="padding:8px 10px; text-align:right; color:#475569;">${Number(f3.rental_units || 0).toLocaleString()} 세대</td>
                                    <td style="padding:8px 10px; text-align:right; color:#0066cc; font-size:13px;">${Number(f3.total_units || 0).toLocaleString()} 세대 (100%)</td>
                                    <td style="padding:8px 10px; color:#64748b; font-size:11px;" colspan="2">상단 KPI 및 STEP 4/5 보고서 자동 연동</td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>

                    <!-- 평형대 추가 및 초기화 인터랙티브 툴바 -->
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-top:10px; padding-top:8px; border-top:1px dashed #cbd5e1;" class="no-print">
                        <div style="display:flex; align-items:center; gap:8px;">
                            <button type="button" onclick="toggleAddUnitMixForm()"
                                    style="display:inline-flex; align-items:center; gap:6px; background:#0066cc; color:#ffffff; font-size:12px; font-weight:800; padding:6px 14px; border-radius:999px; border:none; cursor:pointer; box-shadow:0 2px 6px rgba(0,102,204,0.25);">
                                <span>+ 전용 평형대 추가</span>
                            </button>
                            <button type="button" onclick="resetUnitMixToDefault()"
                                    style="display:inline-flex; align-items:center; gap:4px; background:#f1f5f9; color:#475569; font-size:11.5px; font-weight:700; padding:6px 12px; border-radius:999px; border:1px solid #cbd5e1; cursor:pointer;">
                                <span>기본 5대 평형 복원</span>
                            </button>
                        </div>
                        <div style="font-size:11px; color:#64748b;">
                            * 각 평형의 시세·세대수 셀을 직접 수정하거나, 원하는 전용면적(㎡) 평형대를 자유롭게 추가·삭제할 수 있습니다.
                        </div>
                    </div>

                    <!-- 인라인 전용 평형대 신규 추가 폼 -->
                    <div id="jh-add-unit-mix-form" style="display:none; margin-top:12px; background:#f8fafc; border:1.5px solid #0066cc; border-radius:12px; padding:14px 16px;" class="no-print">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                            <div style="font-size:12.5px; font-weight:800; color:#0066cc;">
                                [신규 전용 평형대 추가] (하이브리드 자동배분 + 수동 조정)
                            </div>
                            <button type="button" onclick="toggleAddUnitMixForm()" style="border:none; background:transparent; font-size:16px; color:#94a3b8; cursor:pointer; font-weight:800;">X</button>
                        </div>
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:10px; margin-bottom:12px;">
                            <div>
                                <label style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:4px;">프리셋 선택</label>
                                <select id="jh-unit-preset-select" onchange="onPresetUnitChange(this)" style="width:100%; height:32px; border:1px solid #cbd5e1; border-radius:6px; font-size:11.5px; font-weight:700; padding:0 6px;">
                                    <option value="CUSTOM">직접 입력</option>
                                    <option value="45">45㎡ (19평) - 1.5/2룸</option>
                                    <option value="52">52㎡ (22평) - 콤팩트 2룸</option>
                                    <option value="60">60㎡ (25평) - 신형 3룸</option>
                                    <option value="70">70㎡ (28평) - 틈새 중소형</option>
                                    <option value="99">99㎡ (38평) - 대형 입문형</option>
                                    <option value="102">102㎡ (40평) - 여유 4룸</option>
                                    <option value="120">120㎡ (46평) - 대형 패밀리</option>
                                    <option value="135">135㎡ (52평) - 테라스/복층</option>
                                    <option value="165">165㎡ (64평) - 펜트하우스</option>
                                </select>
                            </div>
                            <div>
                                <label style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:4px;">평형 명칭 *</label>
                                <input type="text" id="jh-unit-name-input" placeholder="예: 102㎡ (40평)" style="width:100%; height:32px; border:1px solid #cbd5e1; border-radius:6px; font-size:11.5px; font-weight:700; padding:0 8px; box-sizing:border-box;">
                            </div>
                            <div>
                                <label style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:4px;">전용면적(㎡)</label>
                                <input type="number" id="jh-unit-area-input" placeholder="102" step="0.1" min="10" style="width:100%; height:32px; border:1px solid #cbd5e1; border-radius:6px; font-size:11.5px; font-weight:700; padding:0 8px; box-sizing:border-box;">
                            </div>
                            <div>
                                <label style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:4px;">목표 세대수 *</label>
                                <input type="number" id="jh-unit-total-input" placeholder="세대수 입력" step="1" min="1" oninput="autoDistributeNewUnitMix(this.value)" style="width:100%; height:32px; border:1px solid #0066cc; border-radius:6px; font-size:12px; font-weight:800; color:#0066cc; padding:0 8px; box-sizing:border-box;">
                            </div>
                            <div>
                                <label style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:4px;">조합원 배정(세대)</label>
                                <input type="number" id="jh-unit-union-input" placeholder="0" step="1" min="0" style="width:100%; height:32px; border:1px solid #cbd5e1; border-radius:6px; font-size:11.5px; font-weight:700; padding:0 8px; box-sizing:border-box;">
                            </div>
                            <div>
                                <label style="display:block; font-size:11px; font-weight:700; color:#15803d; margin-bottom:4px;">일반분양(세대)</label>
                                <input type="number" id="jh-unit-general-input" placeholder="0" step="1" min="0" style="width:100%; height:32px; border:1px solid #bbf7d0; background:#f0fdf4; border-radius:6px; font-size:11.5px; font-weight:800; color:#15803d; padding:0 8px; box-sizing:border-box;">
                            </div>
                            <div>
                                <label style="display:block; font-size:11px; font-weight:700; color:#64748b; margin-bottom:4px;">공공임대(세대)</label>
                                <input type="number" id="jh-unit-rental-input" placeholder="0" step="1" min="0" style="width:100%; height:32px; border:1px solid #cbd5e1; border-radius:6px; font-size:11.5px; font-weight:700; padding:0 8px; box-sizing:border-box;">
                            </div>
                            <div>
                                <label style="display:block; font-size:11px; font-weight:700; color:#0369a1; margin-bottom:4px;">평당시세(만원)</label>
                                <input type="number" id="jh-unit-price-input" placeholder="선택입력" step="50" style="width:100%; height:32px; border:1px solid #cbd5e1; border-radius:6px; font-size:11.5px; font-weight:700; padding:0 8px; box-sizing:border-box;">
                            </div>
                        </div>
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                            <div style="flex:1; min-width:240px;">
                                <input type="text" id="jh-unit-strategy-input" placeholder="평형 배분 전략 메모 (예: 조합원 중대형 선호 반영 및 일반분양 수익 극대화)" style="width:100%; height:30px; border:1px solid #cbd5e1; border-radius:6px; font-size:11px; padding:0 8px; box-sizing:border-box;">
                            </div>
                            <div style="display:flex; gap:6px;">
                                <button type="button" onclick="submitNewUnitMixRow()" style="background:#0066cc; color:#ffffff; font-size:12px; font-weight:800; padding:6px 16px; border-radius:6px; border:none; cursor:pointer;">
                                    이 평형대 추가 적용
                                </button>
                                <button type="button" onclick="toggleAddUnitMixForm()" style="background:#f1f5f9; color:#64748b; font-size:12px; font-weight:700; padding:6px 12px; border-radius:6px; border:1px solid #cbd5e1; cursor:pointer;">
                                    취소
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- [FUNNEL 4] 세대당 주차대수 · 커뮤니티(지상/지하) · 근린생활시설(지상/지하) 비율 튜닝 바 -->
                <div style="background:#f0f9ff; border:1.5px solid #93c5fd; border-radius:12px; padding:14px 16px; margin-bottom:14px;">
                    <div style="font-size:13px; font-weight:800; color:#0c4a6e; margin-bottom:8px;">
                        🚗 [Funnel 4] 세대당 주차대수(B3 이내 수렴) · 커뮤니티/근생 지하 배치(지상 용적률의 일반분양 주거시설 전환) 결정
                    </div>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px;">
                        <div style="background:#ffffff; border:1px solid #bae6fd; border-radius:10px; padding:10px 12px;">
                            <div style="font-size:11px; color:#0369a1; font-weight:800; margin-bottom:4px;">① 세대당 주차대수 ➔ 최적 지하층수</div>
                            <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
                                <input type="number" value="${f4.parking_per_unit}" step="0.05" min="1.0" max="2.2"
                                       onchange="updateMasterFunnelParam('parking_per_unit', this.value)"
                                       style="width:70px; height:30px; border:1px solid #0284c7; border-radius:6px; padding:0 8px; font-weight:800; color:#0066cc;">
                                <span style="font-size:12px; font-weight:800; color:#0f172a;">대/세대 ➔ 총 ${Number(f4.total_parking_count).toLocaleString()}대 (지하 ${f4.basement_floors}층)</span>
                            </div>
                        </div>
                        <div style="background:#ffffff; border:1px solid #bae6fd; border-radius:10px; padding:10px 12px;">
                            <div style="font-size:11px; color:#0369a1; font-weight:800; margin-bottom:4px;">② 커뮤니티 지하 배치 비율(%) [지상 주거용적률 전환]</div>
                            <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
                                <input type="number" value="${f4.community_ug_pct}" step="5" min="0" max="90"
                                       onchange="updateMasterFunnelParam('community_underground_pct', this.value)"
                                       style="width:65px; height:30px; border:1px solid #0284c7; border-radius:6px; padding:0 8px; font-weight:800; color:#0066cc;">
                                <span style="font-size:11.5px; font-weight:700; color:#15803d;">% 지하배치 (지상 분양주거 +${Number(f4.saved_apt_gfa_by_sunken_sqm).toLocaleString()}㎡ 전환)</span>
                            </div>
                        </div>
                        <div style="background:#ffffff; border:1px solid #bae6fd; border-radius:10px; padding:10px 12px;">
                            <div style="font-size:11px; color:#0369a1; font-weight:800; margin-bottom:4px;">③ 근린생활시설(상가) 비율 & 지상1~2층 비중</div>
                            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                <span style="font-size:11px; color:#475569;">연면적 대비</span>
                                <input type="number" value="${f4.retail_ratio_pct}" step="0.5" min="1.0" max="15.0"
                                       onchange="updateMasterFunnelParam('retail_ratio_pct', this.value)"
                                       style="width:54px; height:28px; border:1px solid #0284c7; border-radius:6px; padding:0 6px; font-weight:800;">
                                <span style="font-size:11px; color:#475569;">% · 지상비중</span>
                                <input type="number" value="${f4.retail_ground_pct}" step="5" min="20" max="100"
                                       onchange="updateMasterFunnelParam('retail_ground_pct', this.value)"
                                       style="width:56px; height:28px; border:1px solid #0284c7; border-radius:6px; padding:0 6px; font-weight:800;">
                                <span style="font-size:11px; font-weight:700; color:#0f172a;">%</span>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- [FUNNEL 5] 📋 최종 건축개요 (Master Building Outline) 완성표 -->
                <div style="background:#ffffff; border:2px solid #0066cc; border-radius:14px; padding:16px 18px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
                        <div style="font-size:14.5px; font-weight:800; color:#0f172a;">
                            📋 [Funnel 5 · 최종 결론] 확정 건축개요서 (Master Building Outline)
                        </div>
                        <span style="background:#0066cc; color:#ffffff; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">
                            1~4단계 의사결정 수렴 완료 · 총회/인허가 표준 양식
                        </span>
                    </div>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(175px, 1fr)); gap:8px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:10px; padding:12px 14px; margin-bottom:12px;">
                        <div>
                            <div style="font-size:10.5px; color:#64748b; font-weight:700;">대지면적 / 용도지역</div>
                            <div style="font-size:13.5px; font-weight:800; color:#0f172a;">${Number(f5.site_area_sqm).toLocaleString()}㎡ (${Number(f5.site_area_py).toLocaleString()}평)</div>
                            <div style="font-size:11px; color:#0066cc; font-weight:700;">${f5.zoning_final}</div>
                        </div>
                        <div>
                            <div style="font-size:10.5px; color:#64748b; font-weight:700;">건축면적 / 건폐율 / 용적률</div>
                            <div style="font-size:13.5px; font-weight:800; color:#0f172a;">${Number(f5.building_footprint_sqm).toLocaleString()}㎡ (건폐율 ${f5.bcr_pct}%)</div>
                            <div style="font-size:11px; color:#15803d; font-weight:800;">계획용적률 ${Number(f5.verified_far_pct).toFixed(1)}%</div>
                        </div>
                        <div>
                            <div style="font-size:10.5px; color:#64748b; font-weight:700;">지상 / 지하 / 총연면적</div>
                            <div style="font-size:13.5px; font-weight:800; color:#0f172a;">총 ${Number(f5.total_gfa_sqm).toLocaleString()}㎡ (${Number(f5.total_gfa_py).toLocaleString()}평)</div>
                            <div style="font-size:11px; color:#475569;">지상 ${Number(f5.aboveground_gfa_py).toLocaleString()}평 + 지하 ${Number(f5.underground_gfa_py).toLocaleString()}평</div>
                        </div>
                        <div>
                            <div style="font-size:10.5px; color:#64748b; font-weight:700;">건축규모 / 세대구성 / 주차</div>
                            <div style="font-size:13.5px; font-weight:800; color:#0066cc;">${f5.scale_str} · 총 ${Number(f5.total_units).toLocaleString()}세대</div>
                            <div style="font-size:11px; color:#0f172a; font-weight:700;">조합 ${f5.union_units} · 일반 ${f5.general_sale_units} · 임대 ${f5.rental_units} / 주차 ${Number(f5.total_parking_count).toLocaleString()}대</div>
                        </div>
                    </div>
                    <div style="overflow-x:auto;">
                        <table style="width:100%; border-collapse:collapse; font-size:12px;">
                            <thead>
                                <tr style="background:#eff6ff; color:#1e3a8a; font-weight:800; border-bottom:1.5px solid #93c5fd;">
                                    <th style="padding:8px 10px; text-align:left;">시설 구분 (지상/지하 배분비율)</th>
                                    <th style="padding:8px 10px; text-align:right;">지상층 연면적</th>
                                    <th style="padding:8px 10px; text-align:right;">지하층 연면적</th>
                                    <th style="padding:8px 10px; text-align:right;">합계 연면적 (평)</th>
                                    <th style="padding:8px 10px; text-align:right;">구성비</th>
                                    <th style="padding:8px 10px; text-align:left;">설계 최적화 효과</th>
                                </tr>
                            </thead>
                            <tbody>${f5RowsHtml}</tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;
    }

    window._forceOpenRulePatchDrawer = false;
    function toggleManualRulePatchDrawer() {
        window._forceOpenRulePatchDrawer = !window._forceOpenRulePatchDrawer;
        if (window._forceOpenRulePatchDrawer) {
            window._srOpenVerificationDrawers = window._srOpenVerificationDrawers || {};
            window._srOpenVerificationDrawers['sr-ondemand-drawer-1'] = true;
        }
        if (_lastDerivedConclusionData) {
            renderConclusionAndLayersBoard(_lastDerivedConclusionData);
        }
    }

    async function submitBackendRuleCorrectionPatch() {
        const d = _lastDerivedConclusionData || {};
        const ss = d.site_summary || _getCurrentSiteParamsForConclusion();
        const vc = d.verified_conclusion || {};
        const catEl = document.getElementById('sr-rule-patch-cat');
        const farEl = document.getElementById('sr-rule-patch-far');
        const reasonEl = document.getElementById('sr-rule-patch-reason');
        const msgEl = document.getElementById('sr-rule-patch-msg');
        const nameEl = document.getElementById('sr-expert-name-input');

        const error_category = catEl ? catEl.value : '일조사선·높이제한 물리적 한계 미반영';
        const corrected_max_far = parseFloat(farEl ? farEl.value : vc.verified_far) || 270.0;
        const correction_reason = (reasonEl ? reasonEl.value : '').trim();
        const expert_name = (nameEl ? nameEl.value : '김중일').trim() || '김중일';

        try {
            const resp = await fetch('/api/scale-review/patch-conclusion-rule', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    address: ss.address,
                    zoning: ss.zoning,
                    error_category,
                    initial_wrong_far: vc.target_far || 300.0,
                    corrected_max_far,
                    correction_reason,
                    expert_name
                })
            });
            const resData = await resp.json();
            if (resData && resData.success) {
                if (msgEl) {
                    msgEl.innerHTML = `✅ ${resData.message}`;
                }
                setTimeout(() => {
                    refreshConclusionAndLayerVerification();
                }, 400);
            }
        } catch (err) {
            if (msgEl) msgEl.textContent = '⚠️ 교정 패치 실패: ' + err.message;
        }
    }

    function applyVerifiedConclusionToAllSteps() {
        if (!_lastDerivedConclusionData || !_lastDerivedConclusionData.verified_conclusion) {
            refreshConclusionAndLayerVerification();
            return;
        }
        const vc = _lastDerivedConclusionData.verified_conclusion;
        const mdf = _lastDerivedConclusionData.master_decision_funnel || {};
        const f2 = mdf.funnel_2_feasibility || {};
        const f5 = mdf.funnel_5_building_outline || {};
        const farVal = Number(vc.verified_far) || 0;
        const unitsVal = Number(vc.total_units) || 0;
        const parkingVal = Number(f5.total_parking_count) || Math.round(unitsVal * 1.5);
        const propVal = (f2.base_proportionality_rate !== undefined && f2.base_proportionality_rate !== null) ? Number(f2.base_proportionality_rate) : null;

        const farSlider = document.getElementById('sim-far-slider');
        if (farSlider && farVal > 0) farSlider.value = farVal;
        const farLbl = document.getElementById('sim-far-label');
        if (farLbl && farVal > 0) farLbl.textContent = farVal.toFixed(1) + '%';

        updateMetricsUI(farVal, unitsVal, parkingVal, propVal);

        const bar = document.getElementById('ui-live-applied-directive-bar');
        const txt = document.getElementById('ui-live-directive-text');
        if (bar && txt) {
            bar.style.display = 'flex';
            txt.innerHTML = `🎯 검증된 결론(<strong>${vc.scenario_title} · 용적률 ${farVal.toFixed(1)}% · 총 ${unitsVal.toLocaleString()}세대</strong>)이 2~4단계 전체 비교표 및 3대 저장소(샤드·지식DB·주간회의)에 즉시 반영되었습니다.`;
        }
        if (typeof commitUnifiedPipelineToAllStores === 'function') {
            commitUnifiedPipelineToAllStores();
        }
    }

    function printAllScaleReviewSteps() {
        const wasWebApp = document.body.classList.contains('sr-webapp-mode');
        const prevTab = document.body.getAttribute('data-sr-app-tab') || '1';
        if (typeof setScaleReviewViewMode === 'function') {
            setScaleReviewViewMode('report');
        } else {
            switchScaleReviewStep('ALL');
        }
        setTimeout(() => {
            window.print();
            if (wasWebApp && typeof switchScaleReviewStep === 'function') {
                setTimeout(() => { switchScaleReviewStep(parseInt(prevTab, 10) || 1); }, 350);
            }
        }, 180);
    }

    // =========================================================================
    // [Funnel 3] 전용 평형대 추가/삭제/인라인 수정 및 하이브리드 연산 핸들러
    // =========================================================================
    window.updateUnitMixCell = function(idx, field, val) {
        if (!window._currentUnitMixSchedule || !window._currentUnitMixSchedule[idx]) return;
        const item = window._currentUnitMixSchedule[idx];
        if (field === 'price_py') {
            item.price_py = (val === '' || val === null || val === undefined) ? null : parseFloat(val);
        } else {
            const num = parseInt(val, 10);
            item[field] = isNaN(num) ? 0 : Math.max(0, num);
        }
        const union = Number(item.union_units) || 0;
        const gen = Number(item.general_units) || 0;
        const rental = Number(item.rental_units) || 0;
        item.subtotal = union + gen + rental;

        if (typeof updateMasterFunnelParam === 'function') {
            updateMasterFunnelParam('custom_unit_mix', window._currentUnitMixSchedule);
        }
    };

    window.removeUnitMixRow = function(idx) {
        if (!window._currentUnitMixSchedule || !window._currentUnitMixSchedule[idx]) return;
        if (window._currentUnitMixSchedule.length <= 1) {
            alert('최소 1개 이상의 평형대가 유지되어야 합니다.');
            return;
        }
        const removedName = window._currentUnitMixSchedule[idx].unit_type || '선택한 평형대';
        if (!confirm('[' + removedName + '] 평형대를 삭제하시겠습니까?')) return;
        window._currentUnitMixSchedule.splice(idx, 1);
        if (typeof updateMasterFunnelParam === 'function') {
            updateMasterFunnelParam('custom_unit_mix', window._currentUnitMixSchedule);
        }
    };

    window.resetUnitMixToDefault = function() {
        if (!confirm('기본 5대 평형 체계(39·49㎡, 59㎡, 74㎡, 84㎡, 114㎡)로 초기화하시겠습니까?')) return;
        if (typeof updateMasterFunnelParam === 'function') {
            updateMasterFunnelParam('custom_unit_mix', null);
        }
    };

    window.toggleAddUnitMixForm = function() {
        const form = document.getElementById('jh-add-unit-mix-form');
        if (!form) return;
        if (form.style.display === 'none' || form.style.display === '') {
            form.style.display = 'block';
            try { document.getElementById('jh-unit-preset-select')?.focus(); } catch (_) {}
        } else {
            form.style.display = 'none';
        }
    };

    window.autoDistributeNewUnitMix = function(totalStr) {
        const total = parseInt(totalStr, 10);
        if (isNaN(total) || total <= 0) return;
        const area = parseFloat(document.getElementById('jh-unit-area-input')?.value || '60');
        let rental = 0;
        if (area <= 60) {
            rental = Math.round(total * 0.15);
        }
        const rem = total - rental;
        const union = Math.round(rem * 0.5);
        const gen = rem - union;

        const unionEl = document.getElementById('jh-unit-union-input');
        const genEl = document.getElementById('jh-unit-general-input');
        const rentalEl = document.getElementById('jh-unit-rental-input');
        if (unionEl) unionEl.value = union;
        if (genEl) genEl.value = gen;
        if (rentalEl) rentalEl.value = rental;
    };

    window.onPresetUnitChange = function(selectEl) {
        const val = selectEl.value;
        const nameEl = document.getElementById('jh-unit-name-input');
        const areaEl = document.getElementById('jh-unit-area-input');
        const noteEl = document.getElementById('jh-unit-strategy-input');
        const presets = {
            '45': { name: '45㎡ (19평)', area: 45.0, note: '초소형 1.5~2룸 청년/신혼부부 특화' },
            '52': { name: '52㎡ (22평)', area: 52.0, note: '콤팩트 2룸 실속형 평면' },
            '60': { name: '60㎡ (25평)', area: 60.0, note: '신형 3룸 인기 평형' },
            '70': { name: '70㎡ (28평)', area: 70.0, note: '틈새 중소형 가성비 평형' },
            '99': { name: '99㎡ (38평)', area: 99.0, note: '대형 입문 준대형 평면' },
            '102': { name: '102㎡ (40평)', area: 102.0, note: '여유로운 4룸 조합원 선호 평면' },
            '120': { name: '120㎡ (46평)', area: 120.0, note: '대형 패밀리 하이엔드 평면' },
            '135': { name: '135㎡ (52평)', area: 135.0, note: '테라스/복층 펜트하우스' },
            '165': { name: '165㎡ (64평)', area: 165.0, note: '최고급 펜트하우스 최상층 특화' }
        };
        if (presets[val]) {
            if (nameEl) nameEl.value = presets[val].name;
            if (areaEl) areaEl.value = presets[val].area;
            if (noteEl) noteEl.value = presets[val].note;
            const totalVal = document.getElementById('jh-unit-total-input')?.value;
            if (totalVal) window.autoDistributeNewUnitMix(totalVal);
        } else if (val === 'CUSTOM') {
            if (nameEl) nameEl.value = '';
            if (areaEl) areaEl.value = '';
            if (noteEl) noteEl.value = '';
        }
    };

    window.submitNewUnitMixRow = function() {
        const name = (document.getElementById('jh-unit-name-input')?.value || '').trim();
        if (!name) {
            alert('평형 명칭을 입력해 주십시오 (예: 102㎡ (40평)).');
            document.getElementById('jh-unit-name-input')?.focus();
            return;
        }
        const area = parseFloat(document.getElementById('jh-unit-area-input')?.value || '0');
        const union = parseInt(document.getElementById('jh-unit-union-input')?.value || '0', 10) || 0;
        const gen = parseInt(document.getElementById('jh-unit-general-input')?.value || '0', 10) || 0;
        const rental = parseInt(document.getElementById('jh-unit-rental-input')?.value || '0', 10) || 0;
        const price = parseFloat(document.getElementById('jh-unit-price-input')?.value || '');
        const note = (document.getElementById('jh-unit-strategy-input')?.value || '').trim();

        const subtotal = union + gen + rental;
        if (subtotal <= 0) {
            alert('최소 1세대 이상의 세대수를 배정해 주십시오.');
            document.getElementById('jh-unit-total-input')?.focus();
            return;
        }

        if (!window._currentUnitMixSchedule) {
            window._currentUnitMixSchedule = [];
        }

        window._currentUnitMixSchedule.push({
            unit_type: name,
            area_sqm: area > 0 ? area : null,
            union_units: union,
            general_units: gen,
            rental_units: rental,
            subtotal: subtotal,
            ratio_pct: 0,
            price_py: isNaN(price) ? null : price,
            strategy_note: note || '신규 커스텀 전용 평형',
            is_custom: true
        });

        if (typeof updateMasterFunnelParam === 'function') {
            updateMasterFunnelParam('custom_unit_mix', window._currentUnitMixSchedule);
        }
        window.toggleAddUnitMixForm();
    };

    function searchVWorldAddress(q) {
        if (q) document.getElementById('address-search-input').value = q;
        return lookupVWorldAddress();
    }

    function computeDynamicScaleMetrics() {
        return onQuickSliderChange();
    }

    function _bootScaleReviewPlatform() {
        try { ensureCopilotMountedToBody(); } catch (e) { console.warn('Copilot mount warning:', e); }
        try { switchScaleReviewStep(1); } catch (e) { console.warn('Step switch warning:', e); }
        // [가짜 초기값 0% 원칙] 서울 중립 좌표(37.5665, 126.9780)로 빈 배경지도 초기화
        try { if (typeof initVWorldMap === 'function') initVWorldMap(37.5665, 126.9780); } catch (e) { console.warn('Map init warning:', e); }
        const initAddrVal = (document.getElementById('address-search-input')?.value || '').trim();
        if (initAddrVal) {
            try { syncNormativeControlsFromState(); } catch (_) {}
            try { runNormativeHierarchyEvaluation(); } catch (_) {}
            try { refreshConclusionAndLayerVerification(); } catch (_) {}
        }
        setTimeout(() => {
            isInitialPageBoot = false;
            const curAddr = (document.getElementById('address-search-input')?.value || '').trim();
            if (curAddr && typeof loadProjectPipelineState === 'function') {
                loadProjectPipelineState();
            }
        }, 900);

        // [지식DB ↔ 규모검토 크로스 탭 자동 시뮬레이션 연동]
        try {
            const params = new URLSearchParams(window.location.search);
            const fromKb = params.get('from_kb');
            const kbQuery = params.get('q');
            if (fromKb && kbQuery) {
                setTimeout(() => {
                    const panel = document.getElementById('sr-ai-copilot-panel');
                    if (panel) panel.classList.add('open');
                    syncBodyCopilotPushClass();
                    sendCopilotQuickPrompt(kbQuery);
                }, 350);
            }
        } catch (e) {}
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootScaleReviewPlatform);
    } else {
        _bootScaleReviewPlatform();
    }
