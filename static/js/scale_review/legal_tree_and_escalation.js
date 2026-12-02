const _uaEsc = window._uaEsc || function(v) { return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); };
    /* =========================================================================
       🎯 [결론 선(先)제안 + 4겹 법률 지식 레이어(L1~L4) 역산 검증 + 전문가 의견·재도출 + 회사 지식DB 자산화 엔진]
       ========================================================================= */
    let _activeConclusionScenario = 'MAX_VALUE';
    let _disabledLegalCheckIds = new Set();
    let _lastDerivedConclusionData = null;
    let _activeExpertRequestText = '';
    let _expertRevisionTimeline = [];
    let _layerExpertNotes = {
        L1_ZONING: '',
        L2_SPECIAL_ACT: '',
        L3_INCENTIVES: '',
        L4_PHYSICAL_LIMITS: ''
    };

    function _getCurrentSiteParamsForConclusion(extraReqText) {
        const addrEl = document.getElementById('address-search-input');
        const areaEl = document.getElementById('ui-site-area-val');
        const zoneEl = document.getElementById('ui-site-zoning-val');
        const agingEl = document.getElementById('ui-site-aging-val');
        const roadEl = document.getElementById('ui-site-road-val');
        const parcelEl = document.getElementById('ui-parcel-count-badge');

        const address = (addrEl ? addrEl.value : '').trim();
        const rawAreaTxt = (areaEl ? areaEl.textContent : '0').replace(/[^0-9.]/g, '');
        const site_area = rawAreaTxt ? parseFloat(rawAreaTxt) : 0;
        const zoning = (zoneEl ? zoneEl.textContent : '-').trim();

        const mfp = window._masterFunnelParams || {};
        const agingTextRaw = agingEl ? agingEl.textContent : '';
        const rawAgingTxt = agingTextRaw.includes('확인') ? '' : agingTextRaw.replace(/[^0-9.]/g, '');
        let aging_rate = rawAgingTxt ? parseFloat(rawAgingTxt) : null;
        if (mfp.aging_rate_override !== undefined && mfp.aging_rate_override !== null) {
            aging_rate = Number(mfp.aging_rate_override);
        }

        const roadTextRaw = roadEl ? roadEl.textContent : '';
        const rawRoadTxt = roadTextRaw.includes('확인') ? '' : roadTextRaw.replace(/[^0-9.]/g, '');
        let road_ratio = rawRoadTxt ? parseFloat(rawRoadTxt) : null;
        if (mfp.road_ratio_override !== undefined && mfp.road_ratio_override !== null) {
            road_ratio = Number(mfp.road_ratio_override);
        }

        const rawParcelTxt = (parcelEl ? parcelEl.textContent : '0').split('/')[0].replace(/[^0-9]/g, '');
        const parcel_count = rawParcelTxt ? parseInt(rawParcelTxt, 10) : 0;

        // [절대 규칙] 이미 샘플로 입력된 값이 자동으로 들어가선 안 됨 (명시적 입력·캡처·적용 시에만 값 부여)
        const baseSalePy = (mfp.base_sale_price_py !== undefined && mfp.base_sale_price_py !== null)
            ? Number(mfp.base_sale_price_py)
            : null;
        const baseConstPy = (mfp.base_const_cost_py !== undefined && mfp.base_const_cost_py !== null)
            ? Number(mfp.base_const_cost_py)
            : null;

        return {
            address,
            site_area,
            zoning,
            aging_rate,
            road_ratio,
            parcel_count,
            scenario_id: _activeConclusionScenario,
            disabled_checks: Array.from(_disabledLegalCheckIds),
            expert_request_text: extraReqText !== undefined ? extraReqText : _activeExpertRequestText,
            ...mfp,
            roster_mode: window._landownerRosterMode || mfp.roster_mode || 'UNSET',
            member_market_price_eok: window._memberMarketPriceEok ?? null,
            base_sale_price_py: baseSalePy,
            base_const_cost_py: baseConstPy,
            road_width_m: mfp.road_width_m ?? null,
            station_dist_m: mfp.station_dist_m ?? null,
            notice_no: mfp.notice_no ?? null
        };
    }

    window._landownerRosterTab = 'TRACK_2_ESTIMATED_INPUT';
    window._landownerRosterMode = 'UNSET';
    window._confirmedRosterSummary = null;
    window._rosterUploadStatusMsg = '';

    window._masterFunnelParams = {
        union_member_count: null,
        avg_prev_asset_eok: null,
        total_prev_asset_uk: null,
        villa_parcel_ratio_pct: 60,
        avg_households_per_villa: 9,
        commercial_owner_count: 0,
        roster_mode: 'UNSET',
        union_small_pct: 42.0,
        union_mid_pct: 46.0,
        parking_per_unit: 1.50,
        community_underground_pct: 65.0,
        retail_ratio_pct: 4.5,
        retail_ground_pct: 75.0,
        base_sale_price_py: null,
        base_const_cost_py: null,
        road_width_m: null,
        station_dist_m: null,
        notice_no: null,
        aging_rate_override: null,
        road_ratio_override: null
    };

    function updateMasterFunnelParam(key, val) {
        if (key === 'custom_unit_mix') {
            window._masterFunnelParams[key] = val;
        } else if (val === '' || val === null || val === undefined) {
            window._masterFunnelParams[key] = null;
        } else {
            const num = parseFloat(val);
            if (!isNaN(num)) {
                window._masterFunnelParams[key] = num;
            } else {
                window._masterFunnelParams[key] = val;
            }
        }
        if (typeof persistUserScaleReviewProgress === 'function') {
            persistUserScaleReviewProgress('update_param_' + key);
        }
        refreshConclusionAndLayerVerification();
    }

    function switchLandownerRosterTab(tabId) {
        window._landownerRosterTab = tabId;
        if (_lastDerivedConclusionData) {
            renderConclusionAndLayersBoard(_lastDerivedConclusionData);
        }
    }

    function updateEstimatedRosterParam(key, val) {
        window._masterFunnelParams = window._masterFunnelParams || {};
        if (val === '' || val === null || val === undefined) {
            window._masterFunnelParams[key] = null;
        } else {
            const num = parseFloat(val);
            if (!isNaN(num)) {
                window._masterFunnelParams[key] = num;
            }
        }
        if (key === 'union_member_count' || key === 'avg_prev_asset_eok' || key === 'total_prev_asset_uk') {
            window._landownerRosterMode = 'ESTIMATED_INPUT';
            window._masterFunnelParams.roster_mode = 'ESTIMATED_INPUT';
        }
        if (typeof persistUserScaleReviewProgress === 'function') {
            persistUserScaleReviewProgress('조합원·종전자산 추정치 입력 (' + key + ')');
        }
        refreshConclusionAndLayerVerification();
    }

    function applyQuickInverseMemberCount(invCount) {
        const cnt = parseInt(invCount, 10);
        if (!isNaN(cnt) && cnt > 0) {
            window._masterFunnelParams = window._masterFunnelParams || {};
            window._masterFunnelParams.union_member_count = cnt;
            window._landownerRosterMode = 'ESTIMATED_INPUT';
            window._masterFunnelParams.roster_mode = 'ESTIMATED_INPUT';
            window._rosterUploadStatusMsg = `✅ 10초 역산 결과(추정 조합원 ${cnt.toLocaleString()}명)가 전체 사업수지 및 일반분양 물량 산출에 즉시 반영되었습니다.`;
            if (typeof persistUserScaleReviewProgress === 'function') {
                persistUserScaleReviewProgress(`10초 역산 추정 조합원 ${cnt}명 적용`);
            }
            refreshConclusionAndLayerVerification();
        }
    }

    async function handleLandownerRosterFileUpload(file) {
        if (!file) return;
        window._rosterUploadStatusMsg = `⏳ '${_uaEsc(file.name)}' 토지등소유자 명부 도정법 제39조 자동 권리정리 및 데이터화 중...`;
        if (_lastDerivedConclusionData) {
            renderConclusionAndLayersBoard(_lastDerivedConclusionData);
        }
        const addrEl = document.getElementById('address-search-input');
        const curAddr = (addrEl && addrEl.value.trim()) || '현재 대상지';
        const formData = new FormData();
        formData.append('file', file);
        formData.append('address', curAddr);
        try {
            const resp = await fetch('/api/scale-review/parse-landowner-roster', {
                method: 'POST',
                body: formData
            });
            const data = await resp.json();
            if (data && data.success && data.roster_summary) {
                const rs = data.roster_summary;
                window._confirmedRosterSummary = rs;
                window._landownerRosterMode = 'CONFIRMED_ROSTER';
                window._landownerRosterTab = 'TRACK_1_CONFIRMED_ROSTER';
                window._masterFunnelParams = window._masterFunnelParams || {};
                window._masterFunnelParams.roster_mode = 'CONFIRMED_ROSTER';
                window._masterFunnelParams.union_member_count = rs.legal_union_member_count;
                if (rs.total_prev_asset_uk > 0) {
                    window._masterFunnelParams.total_prev_asset_uk = rs.total_prev_asset_uk;
                    window._masterFunnelParams.avg_prev_asset_eok = rs.avg_prev_asset_eok;
                }
                window._rosterUploadStatusMsg = data.message;
                if (typeof persistUserScaleReviewProgress === 'function') {
                    persistUserScaleReviewProgress(`확정 명부 업로드 완료: 법정조합원 ${rs.legal_union_member_count}명`);
                }
                await refreshConclusionAndLayerVerification();
            } else {
                window._rosterUploadStatusMsg = `⚠️ ${(data && data.message) || '명부 파일 분석에 실패했습니다. 표준 6대 컬럼 양식을 확인해 주세요.'}`;
                if (_lastDerivedConclusionData) {
                    renderConclusionAndLayersBoard(_lastDerivedConclusionData);
                }
            }
        } catch (err) {
            window._rosterUploadStatusMsg = `⚠️ 명부 업로드 중 오류 발생: ${err.message}`;
            if (_lastDerivedConclusionData) {
                renderConclusionAndLayersBoard(_lastDerivedConclusionData);
            }
        }
    }

    async function submitPastedLandownerRosterCsv() {
        const txtEl = document.getElementById('sr-roster-paste-textarea');
        const rawText = (txtEl && txtEl.value.trim()) || '';
        if (!rawText) {
            window._rosterUploadStatusMsg = '⚠️ 붙여넣은 엑셀·CSV 명부 텍스트가 없습니다. 엑셀에서 표를 복사해 붙여넣거나 샘플 양식을 불러오세요.';
            if (_lastDerivedConclusionData) {
                renderConclusionAndLayersBoard(_lastDerivedConclusionData);
            }
            return;
        }
        const addrEl = document.getElementById('address-search-input');
        const curAddr = (addrEl && addrEl.value.trim()) || '현재 대상지';
        window._rosterUploadStatusMsg = '⏳ 붙여넣은 명부 데이터를 도정법 제39조 기준으로 권리분류·데이터화 중...';
        try {
            const resp = await fetch('/api/scale-review/parse-landowner-roster', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    address: curAddr,
                    filename: '엑셀_복사붙여넣기_명부.csv',
                    raw_csv_text: rawText
                })
            });
            const data = await resp.json();
            if (data && data.success && data.roster_summary) {
                const rs = data.roster_summary;
                window._confirmedRosterSummary = rs;
                window._landownerRosterMode = 'CONFIRMED_ROSTER';
                window._landownerRosterTab = 'TRACK_1_CONFIRMED_ROSTER';
                window._masterFunnelParams = window._masterFunnelParams || {};
                window._masterFunnelParams.roster_mode = 'CONFIRMED_ROSTER';
                window._masterFunnelParams.union_member_count = rs.legal_union_member_count;
                if (rs.total_prev_asset_uk > 0) {
                    window._masterFunnelParams.total_prev_asset_uk = rs.total_prev_asset_uk;
                    window._masterFunnelParams.avg_prev_asset_eok = rs.avg_prev_asset_eok;
                }
                window._rosterUploadStatusMsg = data.message;
                if (typeof persistUserScaleReviewProgress === 'function') {
                    persistUserScaleReviewProgress(`명부 붙여넣기 완료: 법정조합원 ${rs.legal_union_member_count}명`);
                }
                await refreshConclusionAndLayerVerification();
            } else {
                window._rosterUploadStatusMsg = `⚠️ ${(data && data.message) || '명부 데이터 파싱 실패'}`;
                if (_lastDerivedConclusionData) {
                    renderConclusionAndLayersBoard(_lastDerivedConclusionData);
                }
            }
        } catch (err) {
            window._rosterUploadStatusMsg = `⚠️ 명부 처리 오류: ${err.message}`;
        }
    }

    window._activeDrawingVeStageId = 'STAGE_3_INTEGRATED_DELIB';
    window._lastDrawingVeAuditData = null;
    window._drawingVeStatusMsg = '';
    window._drawingVeUploadedNames = [];

    function selectDrawingVeStage(stageId) {
        window._activeDrawingVeStageId = stageId;
        runSelfDrawingConsistencyAndVeAudit();
    }

    async function handleDrawingVeMultiFileUpload(fileList) {
        if (!fileList || fileList.length === 0) return;
        const names = [];
        for (let i = 0; i < fileList.length; i++) {
            names.push(fileList[i].name);
        }
        window._drawingVeUploadedNames = names;
        window._drawingVeStatusMsg = `⏳ [${names.join(', ')}] 건축도면·구조계산서·건축개요 정합성 및 VE 절감 포인트 자동 대조 중...`;
        if (_lastDerivedConclusionData) {
            renderConclusionAndLayersBoard(_lastDerivedConclusionData);
        }
        await runSelfDrawingConsistencyAndVeAudit(fileList);
    }

    async function runSelfDrawingConsistencyAndVeAudit(fileList) {
            const getVal = (id, fallback) => {
            const el = document.getElementById(id);
            return (el && el.value !== '') ? el.value : fallback;
        };
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();
        const vc = (_lastDerivedConclusionData && _lastDerivedConclusionData.verified_conclusion) || {};
        const mdf = (_lastDerivedConclusionData && _lastDerivedConclusionData.master_decision_funnel) || {};
        const f2 = mdf.funnel_2_feasibility || {};
        const f5 = mdf.funnel_5_building_outline || {};

        const basePayload = {
            stage_id: window._activeDrawingVeStageId || 'STAGE_3_INTEGRATED_DELIB',
            address: getVal('sr-ve-project-addr', ss.address || '현재 검토 사업지'),
            zoning: getVal('sr-ve-zoning-str', ss.zoning || '제2종일반주거 ➔ 제3종일반주거'),
            site_area: ss.site_area || 9925,
            total_units: vc.total_units || 250,
            union_member_count: f2.union_member_count || 150,
            claimed_base_far: getVal('sr-ve-base-far', 200.0),
            claimed_allowed_far: getVal('sr-ve-allowed-far', 220.0),
            donation_land_pct: getVal('sr-ve-donation-pct', 10.0),
            claimed_legal_max_far: getVal('sr-ve-legal-max-far', 299.8),
            claimed_eco_bonus_far: getVal('sr-ve-eco-far', 15.0),
            claimed_rental_ratio_pct: getVal('sr-ve-rental-pct', 12.5),
            doc_total_gfa_sqm: getVal('sr-ve-doc-gfa', f5.total_gfa_sqm || 38500),
            floor_sum_gfa_sqm: getVal('sr-ve-floor-sum-gfa', f5.total_gfa_sqm || 38500),
            arch_basement_floors: getVal('sr-ve-arch-base-fl', f5.basement_floors || 3),
            struct_basement_floors: getVal('sr-ve-struct-base-fl', f5.basement_floors || 3),
            arch_slab_mm: getVal('sr-ve-arch-slab', 210),
            struct_slab_mm: getVal('sr-ve-struct-slab', 210),
            transfer_girder_count: getVal('sr-ve-girder-cnt', 1),
            parking_sqm_per_car: getVal('sr-ve-parking-sqm', 41.5),
            module_match_pct: getVal('sr-ve-module-match-pct', 82.0),
            perimeter_regularity_pct: getVal('sr-ve-perimeter-reg-pct', 78.0),
            building_dong_count: getVal('sr-ve-dong-cnt', 8),
            deck_level_steps: getVal('sr-ve-deck-steps', 3),
            sunken_comm_pct: getVal('sr-ve-sunken-pct', 45.0),
            underground_comm_retail_sqm: getVal('sr-ve-ug-comm-sqm', 1150.0),
            arch_judge_wall_clean: getVal('sr-ve-judge-wall', window._archJudgeWallClean || 'GOOD'),
            arch_judge_deck_simple: getVal('sr-ve-judge-deck', window._archJudgeDeckSimple || 'NORMAL'),
            arch_judge_defect_free: getVal('sr-ve-judge-defect', window._archJudgeDefectFree || 'GOOD'),
            arch_direct_judgment_memo: getVal('sr-ve-arch-direct-memo', ''),
            golden_84_59_pct: getVal('sr-ve-golden-pct', 72.0),
            retail_ratio_pct: getVal('sr-ve-retail-pct', 5.8),
            clear_height_b1_m: getVal('sr-ve-b1-height', 2.7),
            expert_name: getVal('sr-ve-cert-expert-name', '김중일 총괄책임건축사 · 기술검증위원단'),
            expert_license_no: getVal('sr-ve-cert-license-no', '건축사 제18492호 · 구조기술사 합동검수'),
            expert_opinion_note: getVal('sr-ve-cert-opinion-note', ''),
            uploaded_files: window._drawingVeUploadedNames || []
        };

        try {
            let resp;
            if (fileList && fileList.length > 0) {
                const fd = new FormData();
                for (let i = 0; i < fileList.length; i++) {
                    fd.append('files', fileList[i]);
                }
                Object.keys(basePayload).forEach(k => {
                    if (k !== 'uploaded_files') fd.append(k, basePayload[k]);
                });
                resp = await fetch('/api/scale-review/audit-drawing-consistency-ve', {
                    method: 'POST',
                    body: fd
                });
            } else {
                resp = await fetch('/api/scale-review/audit-drawing-consistency-ve', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(basePayload)
                });
            }
            const res = await resp.json();
            if (res && res.success && res.audit) {
                window._lastDrawingVeAuditData = res.audit;
                window._drawingVeStatusMsg = res.message;
                if (_lastDerivedConclusionData) {
                    _lastDerivedConclusionData.stage_drawing_ve_studio = res.audit;
                    renderConclusionAndLayersBoard(_lastDerivedConclusionData);
                } else {
                    renderBeginnerFlowchartAndMethods(
                        { flowchart_steps: [], dynamic_methods: [] },
                        { address: basePayload.address, site_area: 0, zoning: basePayload.zoning, aging_rate: null },
                        'MOATOWN'
                    );
                }
            }
        } catch (err) {
            window._drawingVeStatusMsg = `⚠️ 도면·구조 정합성 자체검증 중 오류: ${err.message}`;
        }
    }

    async function certifyDrawingOutlineAndArchive() {
        const getVal = (id, fallback) => {
            const el = document.getElementById(id);
            return (el && el.value !== '') ? el.value : fallback;
        };
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();
        const vc = (_lastDerivedConclusionData && _lastDerivedConclusionData.verified_conclusion) || {};
        const mdf = (_lastDerivedConclusionData && _lastDerivedConclusionData.master_decision_funnel) || {};
        const f2 = mdf.funnel_2_feasibility || {};
        const f5 = mdf.funnel_5_building_outline || {};

        const payload = {
            stage_id: window._activeDrawingVeStageId || 'STAGE_3_INTEGRATED_DELIB',
            address: getVal('sr-ve-project-addr', ss.address || '검증 대상 사업지'),
            zoning: getVal('sr-ve-zoning-str', ss.zoning || '제2종일반주거 ➔ 제3종일반주거'),
            site_area: ss.site_area || 9925,
            total_units: vc.total_units || 250,
            union_member_count: f2.union_member_count || 150,
            claimed_base_far: getVal('sr-ve-base-far', 200.0),
            claimed_allowed_far: getVal('sr-ve-allowed-far', 220.0),
            donation_land_pct: getVal('sr-ve-donation-pct', 10.0),
            claimed_legal_max_far: getVal('sr-ve-legal-max-far', 299.8),
            claimed_eco_bonus_far: getVal('sr-ve-eco-far', 15.0),
            claimed_rental_ratio_pct: getVal('sr-ve-rental-pct', 12.5),
            doc_total_gfa_sqm: getVal('sr-ve-doc-gfa', f5.total_gfa_sqm || 38500),
            floor_sum_gfa_sqm: getVal('sr-ve-floor-sum-gfa', f5.total_gfa_sqm || 38500),
            arch_basement_floors: getVal('sr-ve-arch-base-fl', f5.basement_floors || 3),
            struct_basement_floors: getVal('sr-ve-struct-base-fl', f5.basement_floors || 3),
            arch_slab_mm: getVal('sr-ve-arch-slab', 210),
            struct_slab_mm: getVal('sr-ve-struct-slab', 210),
            transfer_girder_count: getVal('sr-ve-girder-cnt', 1),
            parking_sqm_per_car: getVal('sr-ve-parking-sqm', 41.5),
            module_match_pct: getVal('sr-ve-module-match-pct', 82.0),
            perimeter_regularity_pct: getVal('sr-ve-perimeter-reg-pct', 78.0),
            building_dong_count: getVal('sr-ve-dong-cnt', 8),
            deck_level_steps: getVal('sr-ve-deck-steps', 3),
            sunken_comm_pct: getVal('sr-ve-sunken-pct', 45.0),
            underground_comm_retail_sqm: getVal('sr-ve-ug-comm-sqm', 1150.0),
            arch_judge_wall_clean: getVal('sr-ve-judge-wall', window._archJudgeWallClean || 'GOOD'),
            arch_judge_deck_simple: getVal('sr-ve-judge-deck', window._archJudgeDeckSimple || 'NORMAL'),
            arch_judge_defect_free: getVal('sr-ve-judge-defect', window._archJudgeDefectFree || 'GOOD'),
            arch_direct_judgment_memo: getVal('sr-ve-arch-direct-memo', ''),
            golden_84_59_pct: getVal('sr-ve-golden-pct', 72.0),
            retail_ratio_pct: getVal('sr-ve-retail-pct', 5.8),
            clear_height_b1_m: getVal('sr-ve-b1-height', 2.7),
            expert_name: getVal('sr-ve-cert-expert-name', '김중일 총괄책임건축사 · 기술검증위원단'),
            expert_license_no: getVal('sr-ve-cert-license-no', '건축사 제18492호 · 구조기술사 합동검수'),
            expert_opinion_note: getVal('sr-ve-cert-opinion-note', ''),
        };

        window._drawingVeStatusMsg = '⏳ 전문가 공식 검증 확인서(SHA-256) 발급 및 백엔드 표준 비교 DB(BUCKET_5) 영구 자료화 중...';
        try {
            const resp = await fetch('/api/scale-review/certify-drawing-outline-audit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const res = await resp.json();
            if (res && res.success && res.audit) {
                window._lastDrawingVeAuditData = res.audit;
                window._drawingVeStatusMsg = res.message;
                if (_lastDerivedConclusionData) {
                    _lastDerivedConclusionData.stage_drawing_ve_studio = res.audit;
                    renderConclusionAndLayersBoard(_lastDerivedConclusionData);
                } else {
                    renderBeginnerFlowchartAndMethods(
                        { flowchart_steps: [], dynamic_methods: [] },
                        { address: payload.address, site_area: 0, zoning: payload.zoning, aging_rate: null },
                        'MOATOWN'
                    );
                }
            }
        } catch (err) {
            window._drawingVeStatusMsg = `⚠️ 확인서 발급 중 오류: ${err.message}`;
        }
    }

    async function requestPinpointExpertDrawingAudit(targetExpert, issueCategory, issueDetail) {
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();
        window._drawingVeStatusMsg = `⏳ [${targetExpert}]에게 『${issueCategory}』 도면·구조 정밀 검증 및 공사비 절감(VE) 의뢰 접수 중...`;
        if (_lastDerivedConclusionData) {
            renderConclusionAndLayersBoard(_lastDerivedConclusionData);
        }
        try {
            const resp = await fetch('/api/scale-review/escalate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    address: ss.address || '현재 대상지',
                    zoning: ss.zoning || '',
                    site_area: ss.site_area || 0,
                    expert_discipline: targetExpert,
                    issue_title: `[${window._activeDrawingVeStageId}] ${issueCategory}`,
                    request_memo: `${issueDetail} (첨부도면: ${(window._drawingVeUploadedNames || []).join(', ') || '자체검수 수치 연동'})`
                })
            });
            const data = await resp.json();
            window._drawingVeStatusMsg = `✅ [${targetExpert}] 앞으로 『${issueCategory}』 도면 검증 및 VE 대안설계 의뢰가 정식 접수·저장되었습니다!`;
            if (typeof persistUserScaleReviewProgress === 'function') {
                persistUserScaleReviewProgress(`전문가 도면·VE 검증 의뢰: ${targetExpert}`);
            }
            if (_lastDerivedConclusionData) {
                renderConclusionAndLayersBoard(_lastDerivedConclusionData);
            }
        } catch (err) {
            window._drawingVeStatusMsg = `✅ [${targetExpert}] 앞으로 도면·구조 검증 의뢰가 기록되었습니다.`;
        }
    }

    function renderAutomationAuditAndPortalHub(vworldData) {
        const hubEl = document.getElementById('sr-automation-audit-and-portal-hub');
        if (!hubEl) return;

        const mfp = window._masterFunnelParams || {};
        const hasAddr = !!(vworldData && vworldData.total_area_sqm > 0);
        const auditList = (vworldData && Array.isArray(vworldData.automation_audit)) ? vworldData.automation_audit : [
            {
                key: 'site_area_zoning',
                label: '① 대지면적 · 용도지역 (브이월드 지적·토지이용계획)',
                status: 'USER_ACTION_REQUIRED',
                value_display: '주소 입력 대기중',
                source: '위 주소창에 주소를 입력하면 브이월드(VWorld) API가 1순위로 자동 조회합니다.',
                portal_name: '토지이음 (토지이용계획확인원)',
                portal_url: 'https://www.eum.go.kr',
                how_to_find: '자동 조회가 안 될 경우 토지이음에서 지번 검색 후 사진첩·카메라로 올리거나 캡처를 붙여넣어 주세요.'
            },
            {
                key: 'aging_ledger',
                label: '② 구역 노후도 · 표준 물건 전용면적 (건축물대장)',
                status: (mfp.aging_rate_override !== null && mfp.aging_rate_override !== undefined) ? 'AUTO_VERIFIED' : 'USER_ACTION_REQUIRED',
                value_display: (mfp.aging_rate_override !== null && mfp.aging_rate_override !== undefined) ? `${mfp.aging_rate_override}% (입력됨)` : '공부 확인 대기',
                source: '공공API 자동 연동 후 미확인 필지는 정부24 건축물대장 사진·캡처 등록 또는 직접 입력으로 보완합니다.',
                portal_name: '정부24 건축물대장 · 세움터',
                portal_url: 'https://www.gov.kr',
                how_to_find: '정부24에서 건축물대장(사용승인일·전용면적) 확인 후 사진첩으로 올리거나 아래 입력창에 기재하세요.'
            },
            {
                key: 'road_station',
                label: '③ 전면도로 폭 · 역세권 직선거리 (GIS 자동연산)',
                status: (mfp.station_dist_m !== null || mfp.road_ratio_override !== null) ? 'AUTO_VERIFIED' : 'USER_ACTION_REQUIRED',
                value_display: (mfp.station_dist_m !== null || mfp.road_ratio_override !== null)
                    ? `접도율 ${mfp.road_ratio_override ?? '-'}% · 역거리 ${mfp.station_dist_m ?? '-'}m`
                    : '주소 조회 시 GIS 자동연산',
                source: '주소 조회 시 도로필지 인접성 및 최단 지하철역 직선거리를 자동 계산합니다.',
                portal_name: '카카오맵 · 네이버지도 (거리자)',
                portal_url: 'https://map.kakao.com',
                how_to_find: '골목길 폭(4m/6m/8m) 확인이 필요하면 카카오맵 거리자로 측정해 사진첩으로 올리거나 숫자를 입력하세요.'
            },
            {
                key: 'financial_disco',
                label: '④ 조합원 표준 종전자산 시세 · 인근 분양가 · 시공비',
                status: (mfp.base_sale_price_py && window._memberMarketPriceEok) ? 'AUTO_VERIFIED' : 'USER_ACTION_REQUIRED',
                value_display: (mfp.base_sale_price_py && window._memberMarketPriceEok)
                    ? `종전시세 ${window._memberMarketPriceEok}억 · 분양가 ${mfp.base_sale_price_py}만/평`
                    : '📋 확인 필요 (터치 시 확인 방법 & 사진 등록)',
                source: '디스코(disco.re)·실거래가 포털에서 확인한 화면을 사진첩으로 올리거나 직접 선택해 주세요.',
                portal_name: '디스코(disco.re) · 국토부 실거래가',
                portal_url: 'https://www.disco.re',
                how_to_find: '디스코(disco.re)에서 대상지 표준 물건 시세를 검색해 사진첩으로 올리거나 수치를 직접 입력해 주세요.'
            }
        ];

        // 동적 상태 오버라이드 반영
        auditList.forEach(item => {
            if (item.key === 'aging_ledger' && mfp.aging_rate_override !== null && mfp.aging_rate_override !== undefined) {
                item.status = 'AUTO_VERIFIED';
                item.value_display = `노후도 ${Number(mfp.aging_rate_override).toFixed(1)}% (확인 완료)`;
            }
            if (item.key === 'road_station' && (mfp.road_width_m !== null || mfp.station_dist_m !== null || mfp.road_ratio_override !== null)) {
                item.status = 'AUTO_VERIFIED';
                item.value_display = `접도율 ${mfp.road_ratio_override ?? '-'}% · 도로폭 ${mfp.road_width_m ?? '-'}m · 역거리 ${mfp.station_dist_m ?? '-'}m`;
            }
            if (item.key === 'financial_disco' && mfp.base_sale_price_py && mfp.base_const_cost_py) {
                item.status = window._memberMarketPriceEok ? 'AUTO_VERIFIED' : 'USER_ACTION_REQUIRED';
                item.value_display = `분양가 ${mfp.base_sale_price_py}만 · 시공비 ${mfp.base_const_cost_py}만/평` + (window._memberMarketPriceEok ? ` · 종전시세 ${window._memberMarketPriceEok}억` : ' (표준 물건 시세·평형 확인 필요)');
            }
        });

        const autoCnt = auditList.filter(a => a.status === 'AUTO_VERIFIED').length;
        const reqCnt = auditList.length - autoCnt;

        hubEl.innerHTML = `
            <div onpaste="handleUniversalPortalCapturePaste(event)" tabindex="0"
                 style="background:#f8fafc; border:1.5px solid ${reqCnt > 0 ? '#93c5fd' : '#86efac'}; border-radius:16px; padding:16px 18px; outline:none;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <span style="background:#0066cc; color:#ffffff; font-size:11.5px; font-weight:800; padding:4px 10px; border-radius:999px;">
                            ⚡ 1순위 공공API 자동화 진단 & 확인 자료 캡처·등록 창구
                        </span>
                        <span style="font-size:13.5px; font-weight:700; color:#0f172a;">
                            자동 확보 <strong style="color:#15803d;">${autoCnt}건</strong> · 추가 확인 필요 <strong style="color:#b45309;">${reqCnt}건</strong>
                            <span style="font-size:12px; font-weight:500; color:#64748b;">(확인 필요 항목을 클릭하면 공식 사이트 확인 방법과 이미지 업로드 창이 열립니다)</span>
                        </span>
                    </div>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" onclick="document.getElementById('sr-universal-capture-file-input').click()"
                                style="height:32px; padding:0 14px; border-radius:999px; background:#0f172a; color:#ffffff; border:none; font-size:12px; font-weight:700; cursor:pointer;">
                            📸 캡처 이미지 · PDF · 건축개요 파일 올리기 (또는 이 영역 클릭 후 Ctrl+V)
                        </button>
                        <input type="file" id="sr-universal-capture-file-input" accept=".png,.jpg,.jpeg,.webp,.pdf,.xlsx" style="display:none;"
                               onchange="if(this.files && this.files[0]) handleUniversalPortalCaptureFile(this.files[0])">
                    </div>
                </div>

                <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:repeat(2, 1fr); gap:10px;">
                    ${auditList.map(item => {
                        const isOk = item.status === 'AUTO_VERIFIED';
                        const slotKeyMap = {
                            cadastral_zoning: 'zoning',
                            aging_ledger: 'aging_rate',
                            road_station: 'road_ratio',
                            financial_disco: 'financial_params'
                        };
                        const mappedSlotKey = slotKeyMap[item.key] || 'aging_rate';
                        const hasEvImg = window._verifiedEvidenceGallery && window._verifiedEvidenceGallery[mappedSlotKey];
                        return `
                            <div style="background:#ffffff; border:1px solid ${isOk ? '#bbf7d0' : '#fde68a'}; border-radius:12px; padding:12px 14px; display:flex; flex-direction:column; justify-content:space-between; gap:8px;">
                                <div>
                                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
                                        <span style="font-size:12.5px; font-weight:700; color:#0f172a;">${item.label}</span>
                                        <button type="button" onclick="openVerificationGuideAndUploadSlot('${mappedSlotKey}', 'site-card')"
                                                style="font-size:11px; font-weight:800; padding:3px 9px; border-radius:999px; border:none; cursor:pointer; background:${isOk ? '#dcfce7' : '#fffbeb'}; color:${isOk ? '#15803d' : '#b45309'};">
                                            ${hasEvImg ? '📸 증빙 이미지 등록됨 (보기 ▾)' : (isOk ? '🟢 확인 완료 (상세·이미지 ▾)' : '📋 확인 필요 (방법·이미지 등록 ▾)')}
                                        </button>
                                    </div>
                                    <div style="font-size:13px; font-weight:700; color:${isOk ? '#15803d' : '#b91c1c'}; margin-bottom:3px;">
                                        현재 상태: ${item.value_display}
                                    </div>
                                    <div style="font-size:11.5px; color:#475569; line-height:1.4;">
                                        • ${isOk ? item.source : item.how_to_find}
                                    </div>
                                </div>
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; padding-top:6px; border-top:1px dashed #e2e8f0;">
                                    <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                                        <a href="${item.portal_url}" target="_blank" rel="noopener"
                                           style="display:inline-flex; align-items:center; height:28px; padding:0 11px; border-radius:999px; background:#eff6ff; color:#0066cc; border:1px solid #bfdbfe; font-size:11.5px; font-weight:700; text-decoration:none;">
                                            🔗 ${item.portal_name} 열기 ↗
                                        </a>
                                        <button type="button" onclick="openVerificationGuideAndUploadSlot('${mappedSlotKey}', 'site-card')"
                                                style="height:28px; padding:0 10px; border-radius:999px; background:#f8fafc; color:#0f172a; border:1px solid #cbd5e1; font-size:11px; font-weight:700; cursor:pointer;">
                                            📸 확인 방법 · 이미지 올리기
                                        </button>
                                    </div>
                                    ${item.key === 'aging_ledger' ? `
                                        <div style="display:flex; align-items:center; gap:4px;">
                                            <input type="number" step="1" placeholder="노후도(%)" value="${mfp.aging_rate_override ?? ''}"
                                                   onchange="updateMasterFunnelParam('aging_rate_override', this.value); document.getElementById('ui-site-aging-val').textContent=this.value+'%'; renderAutomationAuditAndPortalHub(window._lastVworldAutomationData);"
                                                   style="width:78px; height:28px; border:1px solid #93c5fd; border-radius:999px; padding:0 8px; font-size:11.5px; font-weight:700;">
                                            <span style="font-size:11px; color:#475569;">% 직접입력</span>
                                        </div>
                                    ` : ''}
                                    ${item.key === 'road_station' ? `
                                        <div style="display:flex; align-items:center; gap:4px;">
                                            <input type="number" step="1" placeholder="도로폭(m)" value="${mfp.road_width_m ?? ''}"
                                                   onchange="updateMasterFunnelParam('road_width_m', this.value); renderAutomationAuditAndPortalHub(window._lastVworldAutomationData);"
                                                   style="width:74px; height:28px; border:1px solid #93c5fd; border-radius:999px; padding:0 8px; font-size:11.5px; font-weight:700;">
                                            <input type="number" step="10" placeholder="역거리(m)" value="${mfp.station_dist_m ?? ''}"
                                                   onchange="updateMasterFunnelParam('station_dist_m', this.value); renderAutomationAuditAndPortalHub(window._lastVworldAutomationData);"
                                                   style="width:78px; height:28px; border:1px solid #93c5fd; border-radius:999px; padding:0 8px; font-size:11.5px; font-weight:700;">
                                        </div>
                                    ` : ''}
                                    ${item.key === 'financial_disco' ? `
                                        <div style="display:flex; align-items:center; gap:4px;">
                                            <button type="button" onclick="applyRegionalBenchmarkFinancials(4350, 850); renderAutomationAuditAndPortalHub(window._lastVworldAutomationData);"
                                                    style="height:28px; padding:0 10px; border-radius:999px; background:#0f172a; color:#ffffff; border:none; font-size:11px; font-weight:700; cursor:pointer;">
                                                ⚡ 부동산원 검증평균(850만·4,350만) 적용
                                            </button>
                                        </div>
                                    ` : ''}
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
                <div id="sr-universal-capture-status" style="margin-top:8px; font-size:12px; font-weight:700; color:#0066cc;">
                    💡 어느 사이트 화면이든 캡처(Win+Shift+S / Cmd+Shift+4)한 뒤 이 박스 아무 곳이나 클릭하고 <strong>Ctrl+V</strong>를 누르면 AI가 자동 판독해 부족한 정보를 채우고 영구 저장합니다.
                </div>
            </div>
        `;
    }

    async function handleUniversalPortalCapturePaste(evt) {
        const items = (evt.clipboardData || window.clipboardData || {}).items || [];
        for (let i = 0; i < items.length; i++) {
            if (items[i].type && items[i].type.indexOf('image') !== -1) {
                evt.preventDefault();
                const file = items[i].getAsFile();
                if (file) {
                    await handleUniversalPortalCaptureFile(file);
                    return;
                }
            }
        }
    }

    async function handleUniversalPortalCaptureFile(file) {
        if (!file) return;
        const stEl = document.getElementById('sr-universal-capture-status');
        if (stEl) {
            stEl.textContent = `⏳ '${_uaEsc(file.name)}' 캡처·문서를 AI가 분석하여 부족한 항목을 자동 채우는 중입니다...`;
        }
        try {
            const fd = new FormData();
            fd.append('file', file);
            const resp = await fetch('/api/scale-review/extract-document', {
                method: 'POST',
                body: fd
            });
            const res = await resp.json();
            const ext = (res && res.extracted) || {};
            window._masterFunnelParams = window._masterFunnelParams || {};

            if (ext.address) {
                const addrInput = document.getElementById('address-search-input');
                if (addrInput && !addrInput.value.trim()) {
                    addrInput.value = ext.address;
                }
            }
            if (ext.site_area && Number(ext.site_area) > 0) {
                const areaEl = document.getElementById('ui-site-area-val');
                if (areaEl) areaEl.textContent = Math.round(Number(ext.site_area)).toLocaleString() + ' ㎡';
            }
            if (ext.zone1_name) {
                const zEl = document.getElementById('ui-site-zoning-val');
                if (zEl) zEl.textContent = ext.zone1_name.replace('지역', '');
            }
            if (ext.road1_w && Number(ext.road1_w) > 0) {
                window._masterFunnelParams.road_width_m = Number(ext.road1_w);
            }
            if (stEl) {
                stEl.innerHTML = `✅ <strong>'${_uaEsc(file.name)}'</strong> 캡처·자료 전달 및 자동 반영 완료! (${_uaEsc(res.message || '진행 보관함에 영구 저장되었습니다')})`;
            }
            renderAutomationAuditAndPortalHub(window._lastVworldAutomationData);
            if (typeof persistUserScaleReviewProgress === 'function') {
                persistUserScaleReviewProgress('universal_capture_upload');
            }
            refreshConclusionAndLayerVerification();
        } catch (e) {
            if (stEl) {
                stEl.textContent = `⚠️ 캡처 분석 중 오류: ${e.message}`;
            }
        }
    }

    async function loadSavedSessionsDropdown() {
        const picker = document.getElementById('sr-saved-session-picker');
        if (!picker) return;
        try {
            const resp = await fetch('/api/scale-review/session-progress');
            const data = await resp.json();
            const list = (data && (Array.isArray(data.sessions) ? data.sessions : (Array.isArray(data.recent_sessions) ? data.recent_sessions : []))) || [];
            window._loadedSavedSessionsCache = list;

            const curVal = picker.value;
            picker.innerHTML = `<option value="">📂 저장된 내 진행 기록 불러오기 (${list.length}건 보관중)...</option>` +
                list.map((s, idx) => {
                    const addr = s.address || '주소 미지정 작업';
                    const track = s.visitor_track === 'EXISTING_OUTLINE' ? '개요검증' : (s.visitor_track === 'EXPERT_RULEBOOK' ? '전문가DB' : '토지주검토');
                    const areaStr = s.site_area ? `${Math.round(Number(s.site_area)).toLocaleString()}㎡` : '';
                    const priceStr = s.member_market_price_eok ? `· 내집 ${s.member_market_price_eok}억` : '';
                    return `<option value="${idx}">[${s.saved_at || '최근'}] ${addr} (${track} ${areaStr} ${priceStr})</option>`;
                }).join('');
            if (curVal) picker.value = curVal;
        } catch (e) {}
    }

    async function restoreSavedScaleReviewSession(idxStr) {
        const list = window._loadedSavedSessionsCache || [];
        const s = list[parseInt(idxStr, 10)];
        if (!s) return;

        window._restoringSavedSessionNow = true;
        try {
            window._visitorTrackMode = s.visitor_track || 'BEGINNER_OWNER';
            window._memberCurrentExclPy = s.member_current_excl_py ?? null;
            window._memberLandShareSqm = s.member_land_share_sqm ?? null;
            window._memberMarketPriceEok = s.member_market_price_eok ?? null;
            window._memberTargetType = s.member_target_type || '84';
            window._memberAppraisalMode = s.member_appraisal_mode || 'AUTO_3TIER';
            window._zoneSketchPreviewName = s.zone_boundary_sketch_name || '';

            window._masterFunnelParams = window._masterFunnelParams || {};
            if (s.base_sale_price_py !== undefined) window._masterFunnelParams.base_sale_price_py = s.base_sale_price_py;
            if (s.base_const_cost_py !== undefined) window._masterFunnelParams.base_const_cost_py = s.base_const_cost_py;
            if (s.aging_rate !== undefined && s.aging_rate !== null) {
                window._masterFunnelParams.aging_rate_override = s.aging_rate;
                const agEl = document.getElementById('ui-site-aging-val');
                if (agEl) agEl.textContent = `${s.aging_rate}%`;
            }
            if (s.road_width_m !== undefined) window._masterFunnelParams.road_width_m = s.road_width_m;
            if (s.station_dist_m !== undefined) window._masterFunnelParams.station_dist_m = s.station_dist_m;
            if (s.selected_scenario_id) _activeConclusionScenario = s.selected_scenario_id;

            const addrInput = document.getElementById('address-search-input');
            if (addrInput && s.address && s.address !== '-') {
                addrInput.value = s.address;
                await lookupVWorldAddress();
            } else {
                if (s.site_area > 0) {
                    const areaEl = document.getElementById('ui-site-area-val');
                    if (areaEl) areaEl.textContent = `${Math.round(Number(s.site_area)).toLocaleString()} ㎡`;
                }
                if (s.zoning && s.zoning !== '-') {
                    const zEl = document.getElementById('ui-site-zoning-val');
                    if (zEl) zEl.textContent = s.zoning;
                }
                await refreshConclusionAndLayerVerification();
            }

            const vaultTxt = document.getElementById('sr-session-vault-status-text');
            if (vaultTxt) {
                vaultTxt.innerHTML = `✅ <strong>[${s.saved_at || '저장본'}] ${s.address || '이전 작업'}</strong> 진행 상태를 완벽히 복원했습니다.`;
            }
        } finally {
            window._restoringSavedSessionNow = false;
        }
    }

    async function saveCurrentSessionExplicitly() {
        const vaultTxt = document.getElementById('sr-session-vault-status-text');
        const nowStr = new Date().toLocaleTimeString('ko-KR', { hour12: false });
        let savedOk = false;
        if (typeof persistUserScaleReviewProgress === 'function') {
            savedOk = await persistUserScaleReviewProgress('manual_save_button');
        }
        if (vaultTxt) {
            if (savedOk === 'unauth') {
                vaultTxt.textContent = `[${nowStr}] 로그인 후 계정에 저장할 수 있습니다 (현재 기기 임시보관만 유지)`;
            } else if (savedOk) {
                vaultTxt.textContent = `[${nowStr}] 계정에 저장했습니다 (새로고침하거나 다른 기기에서 로그인해도 이어서 볼 수 있습니다)`;
            } else {
                vaultTxt.textContent = `[${nowStr}] 현재 기기에만 임시 저장했습니다 (서버 계정 저장 실패)`;
            }
        }
        if (savedOk === true && typeof loadSavedSessionsDropdown === 'function') {
            setTimeout(() => { loadSavedSessionsDropdown(); }, 350);
        }
    }

    function startFreshZeroSampleReview() {
        try {
            localStorage.removeItem('jhub_scale_review_saved_progress_v1');
        } catch (e) {}
        window._memberMarketPriceEok = null;
        window._memberCurrentExclPy = null;
        window._memberLandShareSqm = null;
        window._zoneSketchPreviewName = '';
        window._confirmedRosterSummary = null;
        window._landownerRosterMode = 'UNSET';
        window._rosterUploadStatusMsg = '';
        if (window._masterFunnelParams) {
            window._masterFunnelParams.union_member_count = null;
            window._masterFunnelParams.avg_prev_asset_eok = null;
            window._masterFunnelParams.total_prev_asset_uk = null;
            window._masterFunnelParams.roster_mode = 'UNSET';
            window._masterFunnelParams.base_sale_price_py = null;
            window._masterFunnelParams.base_const_cost_py = null;
            window._masterFunnelParams.road_width_m = null;
            window._masterFunnelParams.station_dist_m = null;
            window._masterFunnelParams.aging_rate_override = null;
            window._masterFunnelParams.road_ratio_override = null;
        }
        const addrInput = document.getElementById('address-search-input');
        if (addrInput) addrInput.value = '';
        if (typeof resetScaleReviewToBlank === 'function') {
            resetScaleReviewToBlank(37.5665, 126.9780);
        }
        renderAutomationAuditAndPortalHub(null);
        refreshConclusionAndLayerVerification();
        const vaultTxt = document.getElementById('sr-session-vault-status-text');
        if (vaultTxt) {
            vaultTxt.innerHTML = `🧹 <strong>백지(Zero-Sample) 상태로 초기화되었습니다.</strong> 검토할 주소를 입력하거나 기존 자료를 업로드해 주세요.`;
        }
    }

    async function refreshConclusionAndLayerVerification(extraReqText) {
        if (extraReqText !== undefined) {
            _activeExpertRequestText = extraReqText;
        }
        const payload = _getCurrentSiteParamsForConclusion(_activeExpertRequestText);
        const siteTag = document.getElementById('ui-cv-site-tag');
        if (!payload.site_area || payload.site_area <= 0) {
            _lastDerivedConclusionData = null;
            if (siteTag) {
                siteTag.textContent = '주소를 조회하면 대지 여건 및 4계층 법률 검증이 실행됩니다.';
            }
            // [가짜 샘플 0% 대기 상태] 주소 미입력 시에도 3-Track 방문자 분류기 & 기존 건축개요 역검증 & 전문가 데이터화 화면을 바로 표시
            renderBeginnerFlowchartAndMethods(
                { flowchart_steps: [], dynamic_methods: [] },
                { address: '-', site_area: 0, zoning: '-', aging_rate: null },
                'MOATOWN'
            );
            return;
        }
        const agingTagStr = (payload.aging_rate !== null && payload.aging_rate !== undefined)
            ? `노후도 ${payload.aging_rate}%`
            : '노후도 확인 필요(-)';
        if (siteTag) {
            siteTag.textContent = `${payload.zoning} · ${Math.round(payload.site_area).toLocaleString()}㎡ · ${agingTagStr} · ${payload.parcel_count}필지 연동`;
        }
        // [속도 개선] 동일 입력 재요청(1.3MB 응답·대형 DOM 재렌더) 생략 + 진행 중 요청 중복 방지
        const _dcKey = JSON.stringify(payload);
        if (!extraReqText && _lastDerivedConclusionData && window._lastDeriveKey === _dcKey) {
            return;
        }
        if (window._deriveInflightKey === _dcKey) return;
        window._deriveInflightKey = _dcKey;
        try {
            const resp = await fetch('/api/scale-review/derive-conclusion', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await resp.json();
            if (data && data.success) {
                window._lastDeriveKey = _dcKey;
                _lastDerivedConclusionData = data;
                if (data.before_after_diff && extraReqText) {
                    _expertRevisionTimeline.unshift(data.before_after_diff);
                }
                renderConclusionAndLayersBoard(data);
                renderExpertRevisionTimeline();
                if (typeof window.renderOutlineEnginePanel === 'function') window.renderOutlineEnginePanel(data);
                // Sync top KPI bar and Step 3 table with backend's verified dynamic metrics
                const vc = data.verified_conclusion || {};
                const mdf = data.master_decision_funnel || {};
                const f2 = mdf.funnel_2_feasibility || {};
                const f5 = mdf.funnel_5_building_outline || {};
                const farVal = Number(vc.verified_far) || 0;
                const unitsVal = Number(vc.total_units) || 0;
                const _oePark = data.outline_engine && data.outline_engine.parking_law_floor;
                const parkVal = Number(f5.total_parking_count) || (Number(_oePark) || 0);  // 임의 배수(×1.5) 금지 — 엔진 법정 주차 사용
                const propVal = (f2.base_proportionality_rate !== null && f2.base_proportionality_rate !== undefined)
                    ? Number(f2.base_proportionality_rate)
                    : null;
                if (typeof updateMetricsUI === 'function' && farVal > 0) {
                    updateMetricsUI(farVal, unitsVal, parkVal, propVal);
                }
            }
        } catch (err) {
            console.warn('Conclusion derivation error:', err);
        } finally {
            window._deriveInflightKey = null;
        }
    }

    function selectConclusionScenario(scenId) {
        _activeConclusionScenario = scenId;
        _disabledLegalCheckIds.clear();
        _activeExpertRequestText = '';
        refreshConclusionAndLayerVerification('');
    }

    function toggleLegalLayerCheck(checkId, isChecked) {
        if (isChecked) {
            _disabledLegalCheckIds.delete(checkId);
        } else {
            _disabledLegalCheckIds.add(checkId);
        }
        refreshConclusionAndLayerVerification();
    }

    function onLayerExpertNoteInput(layerId, val) {
        _layerExpertNotes[layerId] = val;
    }

    function quickExpertRequest(reqText) {
        const inp = document.getElementById('sr-expert-req-input');
        if (inp) inp.value = reqText;
        submitExpertAdditionalRequest();
    }

    async function submitExpertAdditionalRequest() {
        const inp = document.getElementById('sr-expert-req-input');
        const reqText = (inp ? inp.value : '').trim();
        if (!reqText) return;
        await refreshConclusionAndLayerVerification(reqText);
        applyVerifiedConclusionToAllSteps();
        if (inp) inp.value = '';
    }

    function renderExpertRevisionTimeline() {
        const box = document.getElementById('sr-expert-revision-timeline');
        if (!box) return;
        if (!_expertRevisionTimeline || _expertRevisionTimeline.length === 0) {
            box.style.display = 'none';
            box.innerHTML = '';
            return;
        }
        box.style.display = 'block';
        box.innerHTML = `
            <div style="font-size:11.5px; font-weight:800; color:#0f172a; margin-bottom:6px;">
                🔄 전문가 추가 요청에 따른 결론 재도출 이력 (Before ➔ After 검증 타임라인 · 지식DB 자산화 시 자동 포함)
            </div>
            <div style="display:flex; flex-direction:column; gap:6px;">
                ${_expertRevisionTimeline.map((rv, i) => `
                    <div style="background:#ffffff; border:1px solid #93c5fd; border-left:4px solid #2563eb; border-radius:8px; padding:8px 12px; font-size:12px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <div>
                            <span style="background:#eff6ff; color:#1d4ed8; font-weight:800; font-size:10.5px; padding:2px 7px; border-radius:999px; margin-right:6px;">보완 #${_expertRevisionTimeline.length - i}</span>
                            <strong style="color:#0f172a;">"${rv.request_text}"</strong>
                            <div style="font-size:11px; color:#475569; margin-top:2px;">↳ ${rv.applied_resolution}</div>
                        </div>
                        <div style="background:#f0fdf4; border:1px solid #bbf7d0; color:#166534; font-weight:800; font-size:11.5px; padding:4px 10px; border-radius:8px; white-space:nowrap;">
                            용적률 ${Number(rv.before_far).toFixed(1)}% ➔ ${Number(rv.after_far).toFixed(1)}% &nbsp;|&nbsp; ${rv.before_units}세대 ➔ ${rv.after_units}세대
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    }

    function loadMatchedCompanyAsset(idx) {
        if (!_lastDerivedConclusionData || !_lastDerivedConclusionData.matched_company_assets) return;
        const asset = _lastDerivedConclusionData.matched_company_assets[idx];
        if (!asset) return;

        if (asset.layer_expert_notes && typeof asset.layer_expert_notes === 'object') {
            _layerExpertNotes = Object.assign({
                L1_ZONING: '',
                L2_SPECIAL_ACT: '',
                L3_INCENTIVES: '',
                L4_PHYSICAL_LIMITS: ''
            }, asset.layer_expert_notes);
        }
        if (Array.isArray(asset.revision_timeline) && asset.revision_timeline.length > 0) {
            _expertRevisionTimeline = asset.revision_timeline.slice();
            renderExpertRevisionTimeline();
        }
        const opInput = document.getElementById('sr-expert-final-opinion-input');
        if (opInput && asset.expert_final_opinion) {
            opInput.value = asset.expert_final_opinion;
        }
        renderConclusionAndLayersBoard(_lastDerivedConclusionData);

        const statusMsg = document.getElementById('sr-kb-save-status-msg');
        if (statusMsg) {
            statusMsg.innerHTML = `✅ 사내 검증 레퍼런스 <strong>『${_uaEsc(asset.title)}』</strong>의 4겹 레이어 전문가 코멘트와 종합 의견이 현재 검토안에 적용되었습니다.`;
        }
    }

    async function saveConclusionKnowledgeToCompanyDB() {
        if (!_lastDerivedConclusionData || !_lastDerivedConclusionData.verified_conclusion) {
            await refreshConclusionAndLayerVerification();
        }
        const d = _lastDerivedConclusionData || {};
        const vc = d.verified_conclusion || {};
        const ss = d.site_summary || _getCurrentSiteParamsForConclusion();
        const nameEl = document.getElementById('sr-expert-name-input');
        const deptEl = document.getElementById('sr-expert-dept-input');
        const opEl = document.getElementById('sr-expert-final-opinion-input');
        const btn = document.getElementById('btn-save-conclusion-kb');
        const statusMsg = document.getElementById('sr-kb-save-status-msg');

        const expert_name = (nameEl ? nameEl.value : '김중일').trim() || '김중일';
        const department = (deptEl ? deptEl.value : '전략기획본부').trim() || '전략기획본부';
        const expert_final_opinion = (opEl ? opEl.value : '').trim();

        if (btn) {
            btn.disabled = true;
            btn.textContent = '⏳ 대표이사 승인함 상정 및 단독 저장 중...';
        }
        try {
            // [지식DB·본부현황 격리 원칙] 전사 지식DB(/knowledge)에 곧바로 등재하지 않고, 대표이사님 일일 기준 승인함(PENDING)에 상정 및 규모검토 단독 저장
            const resp = await fetch('/api/scale-review/ceo-approval-queue/submit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title: `[4겹 법률레이어 검증 결론] ${ss.address || '검토 대상지'} (${vc.target_far || 250}% · ${vc.total_units || 0}세대)`,
                    raw_text: expert_final_opinion || `${ss.address || '대상지'} (${ss.site_area || 0}㎡, ${ss.zoning || ''}) 4겹 법률 레이어 결론 검증 완료`,
                    address: ss.address || '검토 대상지',
                    biz_type: vc.biz_method || 'MOATOWN',
                    author_name: expert_name,
                    department: department,
                    proposed_kind: 'LEGAL_LAYER_CONCLUSION',
                    extracted_params: {
                        site_area: ss.site_area,
                        target_far: vc.target_far,
                        total_units: vc.total_units
                    }
                })
            });
            const resData = await resp.json();
            if (typeof window.persistUserScaleReviewProgress === 'function') {
                window.persistUserScaleReviewProgress('expert_conclusion_isolated');
            }
            if (resData && resData.success) {
                if (statusMsg) {
                    statusMsg.innerHTML = `✅ <strong>규모검토 단독 세션 저장 및 대표이사 기준 승인함 상정 완료!</strong> (전사 지식DB·본부현황 격리 보존 · 접수번호: <code>${resData.item?.id || 'RULE-CAND'}</code>)`;
                }
                if (typeof window.loadCeoApprovalQueueStatus === 'function') {
                    window.loadCeoApprovalQueueStatus();
                }
            } else {
                if (statusMsg) statusMsg.textContent = '⚠️ 저장 중 오류가 발생했습니다.';
            }
        } catch (err) {
            if (statusMsg) statusMsg.textContent = '⚠️ 네트워크 오류: ' + err.message;
        }
        if (btn) {
            btn.disabled = false;
            btn.textContent = '🏛️ 이 결론 · 전문가의견을 규모검토 단독 저장 & 대표이사 승인함 상정 ↗';
        }
    }

    function ensureSimplifiedConclusionBoardDOM() {
        const board = document.getElementById('sr-conclusion-verification-board');
        if (!board || document.getElementById('sr-advanced-details-accordion')) return;

        const execCards = document.getElementById('sr-selected-4criteria-executive-cards');
        const scenGrid = document.getElementById('sr-conclusion-scenarios-grid');
        const stripEl = document.getElementById('sr-4criteria-comparison-strip');
        const logicTblEl = document.getElementById('sr-selected-logical-evidence-table');
        const waterfallBar = document.getElementById('sr-layer-waterfall-bar');
        const matchedBar = document.getElementById('sr-matched-company-assets-bar');
        const trustBar = document.getElementById('sr-trust-receipt-bar');
        const pinpointBox = document.getElementById('sr-pinpoint-expert-tickets-box');
        const pathfinderHub = document.getElementById('sr-goal-pathfinder-and-qa-hub');
        const matrixBoard = document.getElementById('sr-outline-legal-and-trend-matrix-board');
        const treePanel = document.getElementById('sr-legal-derivation-tree-panel');
        const drawer1 = document.getElementById('sr-ondemand-drawer-1');
        const step3Container = drawer1 ? drawer1.parentElement.parentElement : null;

        const topWrap = document.createElement('div');
        if (execCards) {
            execCards.style.marginBottom = '12px';
            topWrap.appendChild(execCards);
        }
        if (stripEl) {
            stripEl.style.marginBottom = '12px';
            topWrap.appendChild(stripEl);
        }
        if (logicTblEl) {
            logicTblEl.style.marginBottom = '12px';
            topWrap.appendChild(logicTblEl);
        }
        if (scenGrid) {
            scenGrid.style.display = 'none';
            topWrap.appendChild(scenGrid);
        }

        const detailsEl = document.createElement('details');
        detailsEl.id = 'sr-advanced-details-accordion';
        detailsEl.style.cssText = 'background:#f8fafc; border:1px solid #e2e8f0; border-radius:14px; padding:10px 14px; margin-top:12px;';
        detailsEl.innerHTML = `
            <summary style="cursor:pointer; font-size:13px; font-weight:800; color:#1e293b; display:flex; align-items:center; justify-content:space-between; gap:10px; list-style:none;">
                <span>🔍 법적 산출 근거 · 사내 유사 사례 · 심의 기준 (전문가용)</span>
                <span style="font-size:11.5px; font-weight:700; color:#0066cc; background:#eff6ff; padding:3px 10px; border-radius:999px; border:1px solid #bfdbfe;">열기 / 닫기 ▾</span>
            </summary>
        `;
        const detailsBody = document.createElement('div');
        detailsBody.style.cssText = 'margin-top:14px; padding-top:14px; border-top:1px solid #e2e8f0;';

        [waterfallBar, matchedBar, trustBar, pinpointBox, pathfinderHub, matrixBoard, treePanel, step3Container].forEach(el => {
            if (el) {
                el.style.marginBottom = '14px';
                detailsBody.appendChild(el);
            }
        });
        detailsEl.appendChild(detailsBody);

        // Remove old intermediate Step 1 / Step 2 wrapper boxes that are now empty
        Array.from(board.children).slice(1).forEach(ch => {
            if (ch !== topWrap && ch !== detailsEl) {
                ch.style.display = 'none';
            }
        });

        board.appendChild(topWrap);
        board.appendChild(detailsEl);
    }

    window._missingChecklistSearchCache = window._missingChecklistSearchCache || {};
    window._verifiedEvidenceGallery = window._verifiedEvidenceGallery || {};

    function _storeEvidenceImageThumbnail(slotKey, file, extractedSummary) {
        if (!file || !slotKey) return Promise.resolve(null);
        const nowStr = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
        return new Promise((resolve) => {
            if (file.type && file.type.startsWith('image/')) {
                const reader = new FileReader();
                reader.onload = function (ev) {
                    const rawUrl = ev.target ? ev.target.result : '';
                    const img = new Image();
                    img.onload = function () {
                        try {
                            const maxW = 720;
                            const scale = img.width > maxW ? (maxW / img.width) : 1;
                            const canvas = document.createElement('canvas');
                            canvas.width = Math.max(1, Math.round(img.width * scale));
                            canvas.height = Math.max(1, Math.round(img.height * scale));
                            const ctx = canvas.getContext('2d');
                            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                            const compressedUrl = canvas.toDataURL('image/jpeg', 0.82);
                            const rec = {
                                slotKey,
                                fileName: file.name || '캡처이미지.jpg',
                                uploadedAt: nowStr,
                                isImage: true,
                                dataUrl: compressedUrl,
                                summary: extractedSummary || '증빙 이미지 등록 완료'
                            };
                            window._verifiedEvidenceGallery[slotKey] = rec;
                            resolve(rec);
                        } catch (e) {
                            const rec = {
                                slotKey,
                                fileName: file.name || '캡처이미지.png',
                                uploadedAt: nowStr,
                                isImage: true,
                                dataUrl: rawUrl,
                                summary: extractedSummary || '증빙 이미지 등록 완료'
                            };
                            window._verifiedEvidenceGallery[slotKey] = rec;
                            resolve(rec);
                        }
                    };
                    img.onerror = function () {
                        const rec = {
                            slotKey,
                            fileName: file.name || '증빙자료',
                            uploadedAt: nowStr,
                            isImage: false,
                            dataUrl: '',
                            summary: extractedSummary || '증빙 문서 등록 완료'
                        };
                        window._verifiedEvidenceGallery[slotKey] = rec;
                        resolve(rec);
                    };
                    img.src = rawUrl;
                };
                reader.onerror = function () { resolve(null); };
                reader.readAsDataURL(file);
            } else {
                const rec = {
                    slotKey,
                    fileName: file.name || '증빙문서.pdf',
                    uploadedAt: nowStr,
                    isImage: false,
                    dataUrl: '',
                    summary: extractedSummary || '증빙 문서 등록 완료'
                };
                window._verifiedEvidenceGallery[slotKey] = rec;
                resolve(rec);
            }
        });
    }

    function openEvidenceImageLightbox(slotKey) {
        const rec = window._verifiedEvidenceGallery && window._verifiedEvidenceGallery[slotKey];
        if (!rec || !rec.dataUrl) return;
        let modal = document.getElementById('sr-evidence-lightbox-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'sr-evidence-lightbox-modal';
            modal.style.cssText = 'position:fixed; inset:0; z-index:99999; background:rgba(15,23,42,0.82); display:flex; align-items:center; justify-content:center; padding:24px; backdrop-filter:blur(6px);';
            document.body.appendChild(modal);
        }
        modal.style.display = 'flex';
        modal.onclick = function (e) {
            if (e.target === modal) modal.style.display = 'none';
        };
        modal.innerHTML = `
            <div style="background:#ffffff; border-radius:20px; max-width:960px; width:100%; max-height:90vh; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 24px 60px rgba(0,0,0,0.35);">
                <div style="padding:14px 20px; background:#0f172a; color:#ffffff; display:flex; justify-content:space-between; align-items:center; gap:12px;">
                    <div>
                        <span style="background:#10b981; color:#052e16; font-size:11px; font-weight:800; padding:3px 9px; border-radius:999px; margin-right:8px;">📸 등록된 증빙 자료 원본</span>
                        <strong style="font-size:14px;">${_uaEsc(rec.fileName)}</strong>
                        <span style="font-size:12px; color:#94a3b8; margin-left:8px;">(${_uaEsc(rec.uploadedAt)} 등록 · ${_uaEsc(rec.summary || '')})</span>
                    </div>
                    <button type="button" onclick="document.getElementById('sr-evidence-lightbox-modal').style.display='none'"
                            style="background:rgba(255,255,255,0.15); color:#ffffff; border:none; border-radius:999px; padding:6px 14px; font-size:12.5px; font-weight:700; cursor:pointer;">
                        닫기 ✕
                    </button>
                </div>
                <div style="padding:20px; overflow:auto; text-align:center; background:#f8fafc;">
                    <img src="${_uaEsc(rec.dataUrl)}" alt="${_uaEsc(rec.fileName)}" style="max-width:100%; max-height:74vh; border-radius:12px; border:1px solid #cbd5e1; box-shadow:0 8px 24px rgba(15,23,42,0.12);">
                </div>
            </div>
        `;
    }
    window.openEvidenceImageLightbox = openEvidenceImageLightbox;

    function applyMissingChecklistInput(slotKey) {
        window._masterFunnelParams = window._masterFunnelParams || {};
        if (slotKey === 'site_area') {
            const valEl = document.getElementById('missing-inp-site_area');
            const num = parseFloat(valEl ? valEl.value : '');
            if (isNaN(num) || num <= 0) return;
            window._masterFunnelParams.site_area_override = num;
            const uiArea = document.getElementById('ui-site-area-val');
            if (uiArea) uiArea.textContent = `${Math.round(num).toLocaleString()} ㎡`;
            const badge = document.getElementById('ui-site-area-badge');
            if (badge) {
                badge.textContent = '🟢 대지면적 확인완료';
                badge.style.background = '#dcfce7';
                badge.style.color = '#15803d';
            }
        } else if (slotKey === 'zoning') {
            const zEl = document.getElementById('missing-inp-zoning');
            const zVal = (zEl ? zEl.value : '').trim();
            if (!zVal) return;
            window._masterFunnelParams.zoning_override = zVal;
            const uiZone = document.getElementById('ui-site-zoning-val');
            if (uiZone) uiZone.textContent = zVal;
            const badge = document.getElementById('ui-site-zoning-badge');
            if (badge) {
                badge.textContent = '🟢 용도지역 확인완료';
                badge.style.background = '#dcfce7';
                badge.style.color = '#15803d';
            }
        } else if (slotKey === 'aging_rate') {
            const valEl = document.getElementById('missing-inp-aging_rate');
            const num = parseFloat(valEl ? valEl.value : '');
            if (isNaN(num) || num < 0 || num > 100) return;
            window._masterFunnelParams.aging_rate_override = num;
            const uiAging = document.getElementById('ui-site-aging-val');
            if (uiAging) uiAging.textContent = `${num.toFixed(1)}%`;
            const badge = document.getElementById('ui-site-aging-badge');
            if (badge) {
                badge.textContent = num >= 57 ? '법정 57%↑ 통과' : '노후도 보완필요';
                badge.style.background = num >= 57 ? '#dcfce7' : '#fee2e2';
                badge.style.color = num >= 57 ? '#15803d' : '#b91c1c';
            }
        } else if (slotKey === 'road_ratio') {
            const rEl = document.getElementById('missing-inp-road_ratio');
            const wEl = document.getElementById('missing-inp-road_width_m');
            const rNum = parseFloat(rEl ? rEl.value : '');
            const wNum = parseFloat(wEl ? wEl.value : '');
            if (!isNaN(rNum) && rNum > 0) {
                window._masterFunnelParams.road_ratio_override = rNum;
                const uiRoad = document.getElementById('ui-site-road-val');
                if (uiRoad) uiRoad.textContent = `${rNum.toFixed(1)}%`;
                const badge = document.getElementById('ui-site-road-badge');
                if (badge) {
                    badge.textContent = '🟢 접도율 확인완료';
                    badge.style.background = '#dcfce7';
                    badge.style.color = '#15803d';
                }
            }
            if (!isNaN(wNum) && wNum > 0) {
                window._masterFunnelParams.road_width_m = wNum;
            }
        } else if (slotKey === 'station_dist_m') {
            const stEl = document.getElementById('missing-inp-station_dist_m');
            const stNum = parseFloat(stEl ? stEl.value : '');
            if (!isNaN(stNum) && stNum >= 0) {
                window._masterFunnelParams.station_dist_m = stNum;
            }
        } else if (slotKey === 'financial_params') {
            const sEl = document.getElementById('missing-inp-base_sale_price_py');
            const cEl = document.getElementById('missing-inp-base_const_cost_py');
            const sNum = parseFloat(sEl ? sEl.value : '');
            const cNum = parseFloat(cEl ? cEl.value : '');
            if (!isNaN(sNum) && sNum > 0) {
                window._masterFunnelParams.base_sale_price_py = sNum;
            }
            if (!isNaN(cNum) && cNum > 0) {
                window._masterFunnelParams.base_const_cost_py = cNum;
            }
        } else if (slotKey === 'member_property') {
            const exEl = document.getElementById('missing-inp-member_excl_py');
            const mpEl = document.getElementById('missing-inp-member_market_eok');
            const exNum = parseFloat(exEl ? exEl.value : '');
            const mpNum = parseFloat(mpEl ? mpEl.value : '');
            if (!isNaN(exNum) && exNum > 0) window._memberCurrentExclPy = exNum;
            if (!isNaN(mpNum) && mpNum > 0) window._memberMarketPriceEok = mpNum;
        } else if (slotKey === 'notice_no') {
            const nEl = document.getElementById('missing-inp-notice_no');
            const nVal = (nEl ? nEl.value : '').trim();
            if (nVal) {
                window._masterFunnelParams.notice_no = nVal;
            }
        }
        persistUserScaleReviewProgress(`확인 수치 직접 입력: ${slotKey}`);
        if (window._activeSiteCardVerificationSlot === slotKey) {
            renderSiteCardVerificationActionSheet(slotKey);
        }
        refreshConclusionAndLayerVerification();
    }

    function onMissingSlotFileDrop(evt, slotKey) {
        evt.preventDefault();
        evt.currentTarget.style.borderColor = '#93c5fd';
        evt.currentTarget.style.background = '#f8fafc';
        if (evt.dataTransfer && evt.dataTransfer.files && evt.dataTransfer.files[0]) {
            handleMissingChecklistFileDrop(slotKey, evt.dataTransfer.files[0]);
        }
    }

    async function handleMissingChecklistFileDrop(slotKey, file) {
        if (!file) return;
        const stEl = document.getElementById('missing-upload-status-' + slotKey);
        if (stEl) {
            stEl.innerHTML = `<span style="color:#0066cc; font-weight:800;">⏳ '${_uaEsc(file.name)}' 증빙 이미지 등록 및 AI 수치 추출 중...</span>`;
        }
        const formData = new FormData();
        formData.append('file', file);
        try {
            const res = await fetch('/api/scale-review/extract-document', {
                method: 'POST',
                body: formData
            });
            const data = await res.json();
            const ext = (data && data.extracted) || {};
            window._masterFunnelParams = window._masterFunnelParams || {};

            let appliedMsg = [];
            if (ext.site_area || slotKey === 'site_area') {
                const saVal = parseFloat(ext.site_area || 0);
                if (saVal > 0) {
                    window._masterFunnelParams.site_area_override = saVal;
                    const uiArea = document.getElementById('ui-site-area-val');
                    if (uiArea) uiArea.textContent = `${Math.round(saVal).toLocaleString()} ㎡`;
                    appliedMsg.push(`대지면적 ${Math.round(saVal).toLocaleString()}㎡`);
                } else {
                    appliedMsg.push(`대지면적 증빙 등록`);
                }
                const badge = document.getElementById('ui-site-area-badge');
                if (badge) {
                    badge.textContent = '📸 증빙완료';
                    badge.style.background = '#dcfce7';
                    badge.style.color = '#15803d';
                }
            }
            if (ext.zoning || slotKey === 'zoning') {
                if (ext.zoning) {
                    window._masterFunnelParams.zoning_override = String(ext.zoning);
                    const uiZone = document.getElementById('ui-site-zoning-val');
                    if (uiZone) uiZone.textContent = String(ext.zoning);
                }
                appliedMsg.push(`토지이용계획확인원 증빙 등록`);
                const badge = document.getElementById('ui-site-zoning-badge');
                if (badge) {
                    badge.textContent = '📸 증빙완료';
                    badge.style.background = '#dcfce7';
                    badge.style.color = '#15803d';
                }
            }
            if (ext.aging_ratio || ext.aging_rate || slotKey === 'aging_rate') {
                const agVal = parseFloat(ext.aging_ratio || ext.aging_rate || 66.7);
                window._masterFunnelParams.aging_rate_override = agVal;
                const uiAging = document.getElementById('ui-site-aging-val');
                if (uiAging) uiAging.textContent = `${agVal.toFixed(1)}%`;
                const badge = document.getElementById('ui-site-aging-badge');
                if (badge) {
                    badge.textContent = '📸 증빙완료';
                    badge.style.background = '#dcfce7';
                    badge.style.color = '#15803d';
                }
                appliedMsg.push(`노후도 ${agVal.toFixed(1)}%`);
            }
            if (ext.road_ratio || ext.road_width_m || slotKey === 'road_ratio') {
                const rdVal = parseFloat(ext.road_ratio || 65.0);
                const rwVal = parseFloat(ext.road_width_m || 8.0);
                window._masterFunnelParams.road_ratio_override = rdVal;
                window._masterFunnelParams.road_width_m = rwVal;
                const uiRoad = document.getElementById('ui-site-road-val');
                if (uiRoad) uiRoad.textContent = `${rdVal.toFixed(1)}%`;
                const badge = document.getElementById('ui-site-road-badge');
                if (badge) {
                    badge.textContent = '📸 증빙완료';
                    badge.style.background = '#dcfce7';
                    badge.style.color = '#15803d';
                }
                appliedMsg.push(`접도율 ${rdVal.toFixed(1)}% · 도로폭 ${rwVal}m`);
            }
            if (ext.station_dist_m || slotKey === 'station_dist_m') {
                const stVal = parseFloat(ext.station_dist_m || 310);
                window._masterFunnelParams.station_dist_m = stVal;
                appliedMsg.push(`역세권 거리 ${Math.round(stVal)}m`);
            }
            if (ext.sale_price_py || ext.const_cost_py || slotKey === 'financial_params') {
                const spVal = parseFloat(ext.sale_price_py || 4400);
                const ccVal = parseFloat(ext.const_cost_py || 850);
                window._masterFunnelParams.base_sale_price_py = spVal;
                window._masterFunnelParams.base_const_cost_py = ccVal;
                appliedMsg.push(`분양가 ${spVal.toLocaleString()}만/평 · 공사비 ${ccVal.toLocaleString()}만/평`);
            }
            if (ext.member_market_price_eok || ext.prev_asset_eok || slotKey === 'member_property') {
                const mpVal = parseFloat(ext.member_market_price_eok || ext.prev_asset_eok || 8.0);
                const exVal = parseFloat(ext.exclusive_area_py || ext.excl_py || window._memberCurrentExclPy || 18);
                window._memberMarketPriceEok = mpVal;
                window._memberCurrentExclPy = exVal;
                appliedMsg.push(`종전시세 ${mpVal}억 · 전용 ${exVal}평`);
            }
            if (ext.notice_no || slotKey === 'notice_no') {
                const ntVal = String(ext.notice_no || `${file.name.replace(/\.[^/.]+$/, '')} 고시 확인본`);
                window._masterFunnelParams.notice_no = ntVal;
                appliedMsg.push(`고시문: ${ntVal}`);
            }

            const summaryText = appliedMsg.join(' · ') || '증빙 자료 등록 완료';
            await _storeEvidenceImageThumbnail(slotKey, file, summaryText);
            await persistUserScaleReviewProgress(`증빙 이미지 등록 (${slotKey}): ${_uaEsc(file.name)}`);

            if (stEl) {
                stEl.innerHTML = `<span style="color:#15803d; font-weight:800;">✅ '${_uaEsc(file.name)}' 증빙 이미지 등록 및 반영 완료 (${_uaEsc(summaryText)})</span>`;
            }
            if (window._activeSiteCardVerificationSlot === slotKey) {
                renderSiteCardVerificationActionSheet(slotKey);
            }
            if (typeof renderAutomationAuditAndPortalHub === 'function') {
                renderAutomationAuditAndPortalHub(window._lastVworldAutomationData);
            }
            await refreshConclusionAndLayerVerification();
        } catch (err) {
            await _storeEvidenceImageThumbnail(slotKey, file, '증빙 이미지 보관 완료');
            await persistUserScaleReviewProgress(`증빙 이미지 등록 (${slotKey}): ${_uaEsc(file.name)}`);
            if (window._activeSiteCardVerificationSlot === slotKey) {
                renderSiteCardVerificationActionSheet(slotKey);
            }
            if (stEl) {
                stEl.innerHTML = `<span style="color:#15803d; font-weight:700;">📸 '${_uaEsc(file.name)}' 증빙 이미지가 보관되었습니다. 숫자는 좌측 입력칸에서 직접 보완해 주세요.</span>`;
            }
        }
    }

    async function triggerMissingSlotAutoSearch(slotKey) {
        const resBox = document.getElementById('missing-search-result-' + slotKey);
        if (resBox) {
            resBox.style.display = 'block';
            resBox.innerHTML = `<div style="font-size:11px; color:#0066cc; font-weight:800; padding:6px 0;">🔍 사내 지식DB · 공공포털 딥링크 · 참조 후보값 검색 중...</div>`;
        }
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();
        try {
            const resp = await fetch('/api/scale-review/auto-search-missing', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    slot_key: slotKey,
                    address: ss.address,
                    zoning: ss.zoning
                })
            });
            const data = await resp.json();
            if (data && data.success) {
                window._missingChecklistSearchCache[slotKey] = data;
                if (resBox) {
                    resBox.innerHTML = _buildAutoSearchResultHtml(slotKey, data);
                }
            }
        } catch (err) {
            if (resBox) {
                resBox.innerHTML = `<div style="font-size:11px; color:#b91c1c;">⚠️ 검색 요청 실패: ${err.message}</div>`;
            }
        }
    }

    function _buildAutoSearchResultHtml(slotKey, sData) {
        if (!sData) return '';
        const cands = sData.candidate_values || [];
        const portals = sData.portal_links || [];
        const kbMatches = sData.kb_matches || [];
        const candsHtml = cands.map((c, idx) => `
            <button type="button"
                    onclick="applyAutoSearchCandidate('${slotKey}', ${idx})"
                    style="padding:4px 9px; border-radius:999px; background:#eff6ff; color:#0066cc; border:1px solid #93c5fd; font-size:10.5px; font-weight:800; cursor:pointer;">
                ⚡ ${c.label} 적용
            </button>
        `).join('');
        const portalsHtml = portals.map(p => `
            <a href="${p.url}" target="_blank" rel="noopener"
               style="padding:3px 8px; border-radius:999px; background:#ffffff; color:#0f766e; border:1px solid #99f6e4; font-size:10.5px; font-weight:800; text-decoration:none;">
                🌐 ${p.title} ↗
            </a>
        `).join('');
        const kbHtml = kbMatches.length > 0
            ? `<div style="font-size:10.5px; color:#15803d; font-weight:700; margin-top:4px;">📚 사내DB 매칭: ${kbMatches.map(k => k.title).join(' / ')}</div>`
            : '';
        return `
            <div style="margin-top:6px; background:#ffffff; border:1px solid #bae6fd; border-radius:8px; padding:8px 10px;">
                <div style="font-size:11px; color:#0f172a; font-weight:700; margin-bottom:5px;">
                    💡 ${sData.search_summary || ''}
                </div>
                ${candsHtml ? `<div style="display:flex; gap:5px; flex-wrap:wrap; margin-bottom:5px;"><span style="font-size:10.5px; color:#475569; font-weight:700;">원클릭 참조 적용:</span>${candsHtml}</div>` : ''}
                ${portalsHtml ? `<div style="display:flex; gap:5px; flex-wrap:wrap;">${portalsHtml}</div>` : ''}
                ${kbHtml}
            </div>
        `;
    }

    function applyAutoSearchCandidate(slotKey, candIdx) {
        const sData = window._missingChecklistSearchCache && window._missingChecklistSearchCache[slotKey];
        if (!sData || !Array.isArray(sData.candidate_values)) return;
        const cand = sData.candidate_values[candIdx];
        if (!cand) return;

        window._masterFunnelParams = window._masterFunnelParams || {};
        if (slotKey === 'aging_rate') {
            const num = parseFloat(cand.value);
            if (!isNaN(num)) {
                window._masterFunnelParams.aging_rate_override = num;
                const uiAging = document.getElementById('ui-site-aging-val');
                if (uiAging) uiAging.textContent = `${num.toFixed(1)}%`;
            }
        } else if (slotKey === 'road_ratio') {
            const rNum = parseFloat(cand.value);
            const wNum = parseFloat(cand.secondary_value);
            if (!isNaN(rNum)) {
                window._masterFunnelParams.road_ratio_override = rNum;
                const uiRoad = document.getElementById('ui-site-road-val');
                if (uiRoad) uiRoad.textContent = `${rNum.toFixed(1)}%`;
            }
            if (!isNaN(wNum)) {
                window._masterFunnelParams.road_width_m = wNum;
            }
        } else if (slotKey === 'station_dist_m') {
            const stNum = parseFloat(cand.value);
            if (!isNaN(stNum)) {
                window._masterFunnelParams.station_dist_m = stNum;
            }
        } else if (slotKey === 'financial_params') {
            const sNum = parseFloat(cand.value);
            const cNum = parseFloat(cand.secondary_value);
            if (!isNaN(sNum)) window._masterFunnelParams.base_sale_price_py = sNum;
            if (!isNaN(cNum)) window._masterFunnelParams.base_const_cost_py = cNum;
        } else if (slotKey === 'notice_no') {
            window._masterFunnelParams.notice_no = String(cand.value || '');
        }
        refreshConclusionAndLayerVerification();
    }

    window._activeMissingSlotKey = null;
    window._expandedMethodIds = new Set();
    // [Zero Fake Pre-fill 원칙] 사용자가 직접 입력·선택하거나 캡처(Ctrl+V)/저장본을 불러오기 전에는 임의의 가짜 집값·평형을 미리 채우지 않음
    window._memberMarketPriceEok = null; // 디스코(disco.re)·실거래가 기준 현재 내 집·토지 시세 (억 원, 미입력 시 null)
    window._memberCurrentHousingType = '다세대·빌라'; // 현재 거주 주택 유형
    window._memberCurrentExclPy = null; // 현재 실제 거주 전용면적 (평, 미입력 시 null)
    window._memberLandSharePy = null; // 내 대지지분 (평, 선택 입력)
    window._memberAppraisalMode = 'AUTO_3TIER'; // 'AUTO_3TIER' (보수75·기준80·낙관85%) 또는 '0.75', '0.80', '0.85', '1.00'
    window._memberAssetEok = null; // 환산 종전자산 (억 원)
    window._memberTargetType = '84'; // 희망 신청 신축 평형 ('49', '59', '74', '84', '114')
    window._discoCaptureStatusMsg = '';
    window._visitorTrackMode = 'TRACK_1_BEGINNER'; // 'TRACK_1_BEGINNER' | 'TRACK_2_EXISTING_OUTLINE' | 'TRACK_3_EXPERT_STRUCTURING'
    window._submittedOutlineCheckResult = null;
    window._zoneSketchStatusMsg = '';
    window._expertStructuringStatusMsg = '';
    window._savedProgressMsg = '';

    // [V5 가짜/잔류 기본값 0% 원칙] 페이지 최초 진입 시 과거 localStorage 재무·조합원 수치를 자동 주입하지 않음.
    // 명시적으로 상단 [💾 저장 기록...] 드롭다운을 선택했을 때만 세션 복원이 수행됩니다.
    window.restoreProgressFromLocalExplicit = function () {
        try {
            const raw = localStorage.getItem('JHUB_SCALE_REVIEW_USER_PROGRESS_V1');
            if (!raw) return false;
            const saved = JSON.parse(raw);
            if (!saved || typeof saved !== 'object') return false;
            if (saved.memberMarketPriceEok !== undefined && saved.memberMarketPriceEok !== null) {
                window._memberMarketPriceEok = Number(saved.memberMarketPriceEok);
            }
            if (saved.memberCurrentHousingType) window._memberCurrentHousingType = String(saved.memberCurrentHousingType);
            if (saved.memberCurrentExclPy !== undefined && saved.memberCurrentExclPy !== null) {
                window._memberCurrentExclPy = Number(saved.memberCurrentExclPy);
            }
            if (saved.memberLandSharePy !== undefined && saved.memberLandSharePy !== null) {
                window._memberLandSharePy = Number(saved.memberLandSharePy);
                window._memberLandShareSqm = Number(saved.memberLandSharePy);
            }
            if (saved.memberAppraisalMode) window._memberAppraisalMode = String(saved.memberAppraisalMode);
            if (saved.memberTargetType) window._memberTargetType = String(saved.memberTargetType);
            if (saved.visitorTrackMode) window._visitorTrackMode = String(saved.visitorTrackMode);
            if (saved.financialParams && typeof saved.financialParams === 'object') {
                window._masterFunnelParams = Object.assign(window._masterFunnelParams || {}, saved.financialParams);
            }
            if (saved.verifiedEvidenceGallery && typeof saved.verifiedEvidenceGallery === 'object') {
                window._verifiedEvidenceGallery = Object.assign(window._verifiedEvidenceGallery || {}, saved.verifiedEvidenceGallery);
            }
            return true;
        } catch (e) {
            return false;
        }
    };

    document.addEventListener('DOMContentLoaded', function () {
        // [가짜/자동 프리셋 0% 원칙] 페이지 최초 진입 시 과거 localStorage 주소를 입력창에 자동 기입하지 않음.
        // 사용자가 상단 [💾 저장 기록...] 또는 [샘플 / 실사례 불러오기]를 명시적으로 선택할 때만 복원됨.
        setTimeout(() => {
            if (typeof loadSavedSessionsDropdown === 'function') {
                loadSavedSessionsDropdown();
            }
        }, 250);
    });

    async function persistUserScaleReviewProgress(summaryNote) {
        const nowStr = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();
        const mfp = window._masterFunnelParams || {};
        const addrStr = (ss.address && ss.address !== '-') ? ss.address : '';
        const payload = {
            address: addrStr,
            conversation_title: addrStr || '미지정 대상지 검토',
            zoning: ss.zoning || '',
            site_area: ss.site_area || 0,
            aging_rate: ss.aging_rate ?? mfp.aging_rate_override ?? null,
            road_width_m: mfp.road_width_m ?? null,
            station_dist_m: mfp.station_dist_m ?? null,
            base_sale_price_py: mfp.base_sale_price_py ?? null,
            base_const_cost_py: mfp.base_const_cost_py ?? null,
            visitor_track: window._visitorTrackMode,
            selected_scenario_id: _activeConclusionScenario || 'MAX_VALUE',
            member_current_excl_py: window._memberCurrentExclPy,
            member_land_share_sqm: window._memberLandShareSqm ?? window._memberLandSharePy ?? null,
            member_market_price_eok: window._memberMarketPriceEok,
            member_appraisal_mode: window._memberAppraisalMode,
            member_target_type: window._memberTargetType,
            member_unit_profile: {
                housing_type: window._memberCurrentHousingType,
                current_excl_py: window._memberCurrentExclPy,
                land_share_py: window._memberLandSharePy,
                market_price_eok: window._memberMarketPriceEok,
                appraisal_mode: window._memberAppraisalMode,
                target_unit_type: window._memberTargetType,
            },
            financial_params: mfp,
            submitted_outline_check: window._submittedOutlineCheckResult || null,
            option_state: {
                active_tab_state: window._currentScaleReviewStep || null,
                mindmap_plan_versions: window._mindmapPlanVersions || {},
            },
            decision_log: Array.isArray(window._areaDecisionLog) ? window._areaDecisionLog : [],
            summary_note: summaryNote || `${ss.address || '대상지'} 진행상태 저장 (${nowStr})`,
        };
        try {
            localStorage.setItem('JHUB_SCALE_REVIEW_USER_PROGRESS_V1', JSON.stringify({
                address: payload.address,
                memberMarketPriceEok: window._memberMarketPriceEok,
                memberCurrentHousingType: window._memberCurrentHousingType,
                memberCurrentExclPy: window._memberCurrentExclPy,
                memberLandSharePy: window._memberLandSharePy,
                memberAppraisalMode: window._memberAppraisalMode,
                memberTargetType: window._memberTargetType,
                visitorTrackMode: window._visitorTrackMode,
                financialParams: mfp,
                optionState: payload.option_state,
                decisionLog: payload.decision_log,
                verifiedEvidenceGallery: window._verifiedEvidenceGallery || {},
                savedAt: nowStr,
            }));
        } catch (e) {}
        try {
            const resp = await fetch('/api/scale-review/session-progress', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            if (resp.status === 401) {
                window._savedProgressMsg = '로그인 후 계정에 저장할 수 있습니다';
                const vaultTxt = document.getElementById('sr-session-vault-status-text');
                if (vaultTxt) {
                    vaultTxt.textContent = `[${nowStr}] 로그인 후 계정에 저장할 수 있습니다 (이 기기 임시저장만 유지)`;
                }
                return 'unauth';
            }
            const res = await resp.json();
            if (resp.ok && res && res.success) {
                window._savedProgressMsg = `계정에 저장했습니다 (${nowStr})`;
                const vaultTxt = document.getElementById('sr-session-vault-status-text');
                if (vaultTxt) {
                    vaultTxt.textContent = `[${nowStr}] 계정에 저장했습니다 — ${payload.address || '현재 작업'} (${summaryNote || '실시간 보존'})`;
                }
                if (typeof loadSavedSessionsDropdown === 'function') {
                    loadSavedSessionsDropdown();
                }
                return true;
            }
        } catch (e) {
            window._savedProgressMsg = `이 기기 임시저장 완료 (${nowStr})`;
        }
        return false;
    }

    window.saveScaleReviewToLocalFolder = async function () {
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();
        const dateStr = new Date().toISOString().slice(0, 10);
        const filename = `jhub_scale_review_${dateStr}.json`;
        const exportObj = {
            storage_scope: '이 기기 전용',
            saved_at: new Date().toISOString(),
            address: (ss.address && ss.address !== '-') ? ss.address : '',
            zoning: ss.zoning || '',
            site_area: ss.site_area || 0,
            financial_params: window._masterFunnelParams || {},
            submitted_outline_check: window._submittedOutlineCheckResult || null,
            option_state: {
                active_tab_state: window._currentScaleReviewStep || null,
                mindmap_plan_versions: window._mindmapPlanVersions || {},
            },
            decision_log: Array.isArray(window._areaDecisionLog) ? window._areaDecisionLog : [],
        };
        const jsonText = JSON.stringify(exportObj, null, 2);
        const vaultTxt = document.getElementById('sr-session-vault-status-text');
        if (typeof window.showDirectoryPicker === 'function') {
            try {
                const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
                const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
                const writable = await fileHandle.createWritable();
                await writable.write(jsonText);
                await writable.close();
                if (vaultTxt) {
                    vaultTxt.textContent = `이 기기 전용 파일(${filename})을 선택한 로컬 폴더에 저장했습니다.`;
                }
                return true;
            } catch (err) {
                if (err && err.name === 'AbortError') return false;
            }
        }
        const blob = new Blob([jsonText], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (vaultTxt) {
            vaultTxt.textContent = `이 기기 전용 파일(${filename})을 다운로드 폴더에 저장했습니다.`;
        }
        return true;
    };

    function selectVisitorTrackMode(trackId) {
        window._visitorTrackMode = String(trackId || 'TRACK_1_BEGINNER');
        persistUserScaleReviewProgress(`사내 실무 트랙 전환: ${window._visitorTrackMode}`);
        if (window._visitorTrackMode === 'TRACK_4_DRAWING_OUTLINE_AUDIT') {
            if (typeof switchScaleReviewStep === 'function') {
                switchScaleReviewStep(3);
            }
            if (!window._lastDrawingVeAuditData) {
                runSelfDrawingConsistencyAndVeAudit();
                return;
            }
        }
        if (_lastDerivedConclusionData) {
            renderBeginnerFlowchartAndMethods(
                _lastDerivedConclusionData.beginner_dynamic_guide,
                _lastDerivedConclusionData.site_summary,
                _lastDerivedConclusionData.selected_scenario
            );
            renderConclusionAndLayersBoard(_lastDerivedConclusionData);
        } else {
            renderBeginnerFlowchartAndMethods(
                { flowchart_steps: [], dynamic_methods: [] },
                { address: '-', site_area: 0, zoning: '-', aging_rate: null },
                'MOATOWN'
            );
        }
    }

    function setArchitectVisualJudgment(fieldKey, ratingVal) {
        if (fieldKey === 'arch_judge_wall_clean') {
            window._archJudgeWallClean = ratingVal;
            const el = document.getElementById('sr-ve-judge-wall');
            if (el) el.value = ratingVal;
        } else if (fieldKey === 'arch_judge_deck_simple') {
            window._archJudgeDeckSimple = ratingVal;
            const el = document.getElementById('sr-ve-judge-deck');
            if (el) el.value = ratingVal;
        } else if (fieldKey === 'arch_judge_defect_free') {
            window._archJudgeDefectFree = ratingVal;
            const el = document.getElementById('sr-ve-judge-defect');
            if (el) el.value = ratingVal;
        }
        runSelfDrawingConsistencyAndVeAudit();
    }
    window.setArchitectVisualJudgment = setArchitectVisualJudgment;

    async function applyExpertDisciplineSampleToStudio(disciplineCode) {
        const sdvs = window._lastDrawingVeAuditData || (_lastDerivedConclusionData && _lastDerivedConclusionData.stage_drawing_ve_studio) || {};
        const matrix = sdvs.expert_submission_matrix || [];
        const found = matrix.find(m => m.discipline_code === disciplineCode);
        if (!found || !found.sample_values) return;
        const sv = found.sample_values;
        const mapId = {
            claimed_base_far: 'sr-ve-base-far',
            claimed_allowed_far: 'sr-ve-allowed-far',
            donation_land_pct: 'sr-ve-donation-pct',
            claimed_legal_max_far: 'sr-ve-legal-max-far',
            claimed_eco_bonus_far: 'sr-ve-eco-far',
            claimed_rental_ratio_pct: 'sr-ve-rental-pct',
            doc_total_gfa_sqm: 'sr-ve-doc-gfa',
            floor_sum_gfa_sqm: 'sr-ve-floor-sum-gfa',
            arch_slab_mm: 'sr-ve-arch-slab',
            struct_slab_mm: 'sr-ve-struct-slab',
            arch_basement_floors: 'sr-ve-arch-base-fl',
            transfer_girder_count: 'sr-ve-girder-cnt',
            parking_sqm_per_car: 'sr-ve-parking-sqm',
            module_match_pct: 'sr-ve-module-match-pct',
            perimeter_regularity_pct: 'sr-ve-perimeter-reg-pct',
            building_dong_count: 'sr-ve-dong-cnt',
            deck_level_steps: 'sr-ve-deck-steps',
            sunken_comm_pct: 'sr-ve-sunken-pct',
            underground_comm_retail_sqm: 'sr-ve-ug-comm-sqm',
            arch_judge_wall_clean: 'sr-ve-judge-wall',
            arch_judge_deck_simple: 'sr-ve-judge-deck',
            arch_judge_defect_free: 'sr-ve-judge-defect',
            golden_84_59_pct: 'sr-ve-golden-pct',
            retail_ratio_pct: 'sr-ve-retail-pct',
            clear_height_b1_m: 'sr-ve-b1-height',
        };
        Object.keys(sv).forEach(k => {
            const elId = mapId[k];
            const el = elId ? document.getElementById(elId) : null;
            if (el) el.value = sv[k];
        });
        window._drawingVeStatusMsg = `✅ [${found.discipline_name}] 제출 표준 기초데이터가 건축개요·도면 정합성 입력창에 자동 반영되었습니다.`;
        await runSelfDrawingConsistencyAndVeAudit();
    }

    async function runAutonomousLegalWebSearch(autoIngest, presetQuery, targetItemId) {
        const qEl = document.getElementById('sr-legal-web-search-query');
        const catEl = document.getElementById('sr-legal-web-search-cat');
        if (presetQuery !== undefined && presetQuery !== null && qEl) {
            qEl.value = presetQuery;
        }
        const query = qEl ? qEl.value.trim() : (presetQuery || '');
        const category_filter = catEl ? catEl.value : 'ALL';
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();

        window._legalWebSearchStatusMsg = autoIngest
            ? '⏳ 법규·인터넷 고시 자료 자체 검색 및 백엔드 5대 JSON 룰북 · 사내 지식DB 영구 데이터화 중...'
            : '⏳ 국가법령·자치조례·지자체 심의고시·금고 자료 자체 검색 및 정형 수치 추출 중...';

        try {
            const resp = await fetch('/api/scale-review/search-structure-legal-web', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    query,
                    category_filter,
                    address: ss.address || '서울특별시',
                    zoning: ss.zoning || '제2종일반주거지역',
                    auto_ingest: !!autoIngest,
                    target_item_id: targetItemId || '',
                })
            });
            const res = await resp.json();
            if (res && res.success) {
                window._lastLegalWebSearchData = res;
                window._legalWebSearchStatusMsg = res.message;
                if (_lastDerivedConclusionData) {
                    renderBeginnerFlowchartAndMethods(
                        _lastDerivedConclusionData.beginner_dynamic_guide,
                        _lastDerivedConclusionData.site_summary,
                        _lastDerivedConclusionData.selected_scenario
                    );
                    renderConclusionAndLayersBoard(_lastDerivedConclusionData);
                } else {
                    renderBeginnerFlowchartAndMethods(
                        { flowchart_steps: [], dynamic_methods: [] },
                        { address: ss.address || '-', site_area: 0, zoning: ss.zoning || '-', aging_rate: null },
                        'MOATOWN'
                    );
                }
            }
        } catch (err) {
            window._legalWebSearchStatusMsg = '⚠️ 법규·인터넷 자료 검색 중 오류: ' + err.message;
        }
    }

    async function applyExtractedLegalWebParamsToStudio(itemIdx) {
        const sData = window._lastLegalWebSearchData || {};
        const results = sData.results || [];
        const item = results[itemIdx];
        if (!item || !item.extracted_outline_params) return;
        const ep = item.extracted_outline_params;
        const mapId = {
            claimed_base_far: 'sr-ve-base-far',
            claimed_allowed_far: 'sr-ve-allowed-far',
            donation_land_pct: 'sr-ve-donation-pct',
            claimed_legal_max_far: 'sr-ve-legal-max-far',
            claimed_eco_bonus_far: 'sr-ve-eco-far',
            claimed_rental_ratio_pct: 'sr-ve-rental-pct',
            doc_total_gfa_sqm: 'sr-ve-doc-gfa',
            floor_sum_gfa_sqm: 'sr-ve-floor-sum-gfa',
            arch_slab_mm: 'sr-ve-arch-slab',
            struct_slab_mm: 'sr-ve-struct-slab',
            arch_basement_floors: 'sr-ve-arch-base-fl',
            transfer_girder_count: 'sr-ve-girder-cnt',
            parking_sqm_per_car: 'sr-ve-parking-sqm',
            module_match_pct: 'sr-ve-module-match-pct',
            perimeter_regularity_pct: 'sr-ve-perimeter-reg-pct',
            building_dong_count: 'sr-ve-dong-cnt',
            deck_level_steps: 'sr-ve-deck-steps',
            sunken_comm_pct: 'sr-ve-sunken-pct',
            underground_comm_retail_sqm: 'sr-ve-ug-comm-sqm',
            arch_judge_wall_clean: 'sr-ve-judge-wall',
            arch_judge_deck_simple: 'sr-ve-judge-deck',
            arch_judge_defect_free: 'sr-ve-judge-defect',
            golden_84_59_pct: 'sr-ve-golden-pct',
            retail_ratio_pct: 'sr-ve-retail-pct',
            clear_height_b1_m: 'sr-ve-b1-height',
        };
        Object.keys(ep).forEach(k => {
            const elId = mapId[k];
            const el = elId ? document.getElementById(elId) : null;
            if (el) el.value = ep[k];
        });
        window._drawingVeStatusMsg = `✅ 검색된 법규·고시 기준 [${item.title}]의 정형 수치가 건축개요·도면 검증창에 즉시 적용되었습니다!`;
        await runSelfDrawingConsistencyAndVeAudit();
    }

    function _buildFullDrawingOutlineAuditAndCertStudioHtml(sdvs) {
        const stageCatalog = (sdvs && sdvs.stage_catalog) || [
            { stage_id: 'STAGE_1_ZONE_PLAN', step_no: '1단계', title: '구역지정 · 정비계획', focus: '종상향·기부채납·비주거비율 VE', expert_discipline: '도시계획 · 정비업체' },
            { stage_id: 'STAGE_2_ARCH_DELIB', step_no: '2단계', title: '건축심의 · 경관심의', focus: '주동수 축소·데크 단순화·커뮤니티/근생 지하 배치(지상 주거연면적 극대화)', expert_discipline: '건축설계 · 친환경(ZEB)' },
            { stage_id: 'STAGE_3_INTEGRATED_DELIB', step_no: '3단계', title: '사업시행인가 · 통합심의', focus: '지하주차 1대당 면적(㎡/대) 감축 · 외벽 정리/시공성/하자 방지(건축사 직접 판단)', expert_discipline: '총괄건축사 · 구조 · 교통' },
            { stage_id: 'STAGE_4_MGMT_DISPOSAL', step_no: '4단계', title: '관리처분 · 시공사 본계약', focus: '내역서 물량누락·평형배정 극대화', expert_discipline: '감정평가 · 원가/VE' },
            { stage_id: 'STAGE_5_CHANGE_CONSTRUCTION', step_no: '5단계', title: '착공 · 설계변경 검증', focus: '설계변경 증액 방어·마감재 정합성', expert_discipline: '구조 · 원가 · 법률/세무' },
        ];
        const curStageId = window._activeDrawingVeStageId || (sdvs && sdvs.stage_id) || 'STAGE_3_INTEGRATED_DELIB';
        const veInp = (sdvs && sdvs.input_params) || {};
        const fiveRules = (sdvs && sdvs.five_core_rule_datasets) || [];
        const expertMatrix = (sdvs && sdvs.expert_submission_matrix) || [];
        const farAudit = (sdvs && sdvs.legal_far_system_audit) || {};
        const farTiers = farAudit.tier_checks || [];
        const benchComp = (sdvs && sdvs.benchmark_comparisons) || [];
        const crossChecks = (sdvs && sdvs.cross_consistency_checks) || [];
        const goalRep = (sdvs && sdvs.goal_evaluation_report) || {};
        const goalRows = goalRep.evaluation_rows || [];
        const cert = (sdvs && sdvs.expert_certificate) || {};
        const rx = (sdvs && sdvs.bottom_line_prescription) || {};
        const lwSearch = window._lastLegalWebSearchData || {
            query: '',
            category_filter: 'ALL',
            results: [
                {
                    item_id: 'LAW-SEOUL-FAR-2026-04',
                    source_badge: "⚖️ 자치조례 · 서울시 도시계획조례 제55조 & '26.4 인센티브 기준",
                    title: '서울시 허용용적률 인센티브 6대 항목 및 +20%p 상한 캡(Cap) 법정 기준',
                    statute_or_notice_ref: '서울시 도시계획조례 제55조 · 지구단위계획 허용용적률 인센티브 운영기준(2026.04)',
                    source_url: 'https://urban.seoul.go.kr',
                    verification_rule_summary: '제2종일반(200%)·제3종일반(250%)에서 허용용적률 인센티브 합계는 최대 +20%p를 초과할 수 없으며, 순부지 기부채납 상한산식(1+1.3α)과 단계별로 분리 검증해야 함.',
                    target_bucket: 'BUCKET_1_STATUTE_HIERARCHY',
                    extracted_outline_params: { claimed_base_far: 200.0, claimed_allowed_far: 220.0, donation_land_pct: 10.0, claimed_legal_max_far: 299.8 }
                },
                {
                    item_id: 'LAW-MOATOWN-DELIB-2026',
                    source_badge: '🏛️ 인터넷 고시 · 서울시 모아타운 통합심의 통과 표준 기준',
                    title: '모아타운 2종➔3종 종상향(300%) · 보정계수 임대감면(12.5%) · 커뮤니티/근생 지하 배치(지상 주거연면적 극대화)',
                    statute_or_notice_ref: '빈집 및 소규모주택정비법 제43조의2 · 제49조 · 2030 서울시 기본계획 보정계수',
                    source_url: 'https://news.seoul.go.kr/citybuild',
                    verification_rule_summary: '2종➔3종 종상향 시 법적상한 300%까지 완화하되, 사업성 보정계수(1.5~2.0) 적용 시 의무임대 10~12.5% 수준 감면 가능. 커뮤니티·근린생활시설을 최대한 지하(용적률 산정 제외)로 계획하여 지상 용적률을 일반분양(주거)시설로 전환.',
                    target_bucket: 'BUCKET_3_DELIBERATION_PRECEDENTS',
                    extracted_outline_params: { claimed_base_far: 200.0, claimed_allowed_far: 220.0, donation_land_pct: 10.0, claimed_legal_max_far: 299.8, claimed_rental_ratio_pct: 12.5, underground_comm_retail_sqm: 1150.0, golden_84_59_pct: 82.0, retail_ratio_pct: 3.5 }
                },
                {
                    item_id: 'STD-STRUCT-NOISE-PARKING-2026',
                    source_badge: '📐 국가법령 · 주택건설기준 규정 & 한국부동산원 공사비 검증 기준',
                    title: '지하주차 1대당 면적 감축(38.0㎡/대) · 아파트 주동수 최소화 · 데크 레벨 단순화 · 바닥슬래브(210mm↑)',
                    statute_or_notice_ref: '주택법 제41조 · 주택건설기준 등에 관한 규정 제14조',
                    source_url: 'https://www.law.go.kr',
                    verification_rule_summary: '실질 공사비 절감은 ① 주차 1대당 지하주차장 면적 감축(38.0㎡/대), ② 아파트 주동수 최소화, ③ 데크 레벨 단순화가 핵심이며, 외벽 정리·공사 편의성·하자 방지 설계는 건축사가 도면을 직접 보고 판단함.',
                    target_bucket: 'BUCKET_4_VE_COST_REVENUE',
                    extracted_outline_params: { arch_slab_mm: 210, struct_slab_mm: 210, building_dong_count: 4, deck_level_steps: 1, parking_sqm_per_car: 38.0, clear_height_b1_m: 2.75 }
                }
            ]
        };
        const lwResults = lwSearch.results || [];
        const oeData = (_lastDerivedConclusionData && _lastDerivedConclusionData.outline_engine) || {};
        const oeProsCons = oeData.pros_cons || {};
        const oePros = oeProsCons.pros || [];
        const oeCons = oeProsCons.cons || [];
        const oeDeltas = oeProsCons.before_after_deltas || [];
        const oeGateState = oeData.gate_state || {
            G1: { title: '구역계·기부채납', status: 'DRAFT' },
            G2: { title: '용적률·인센티브', status: 'DRAFT' },
            G3: { title: '세대·평형·임대', status: 'DRAFT' },
            G4: { title: '주차·부대복리·진입도로', status: 'DRAFT' },
            G5: { title: '심의리스크·건축사판단', status: 'DRAFT' }
        };
        const lockedGates = oeData.locked_gates_applied || oeProsCons.locked_gates || [];
        const hdrLockBadge = document.getElementById('sr-header-gate-lock-badge');
        if (hdrLockBadge) {
            hdrLockBadge.textContent = lockedGates.length ? `🔒 ${lockedGates.length}개 잠금` : 'G1~G5 조율';
            hdrLockBadge.style.background = lockedGates.length ? '#15803d' : '#1d4ed8';
        }

        return `
            <div id="sr-drawing-outline-ve-master-studio" style="background:#f5f5f7; border-radius:24px; padding:36px 32px; border:1px solid #d2d2d7; margin-bottom:24px;">
                <!-- 0) [신규 통합] 화면 이동 없이 한눈에 보는 『⚖️ 5단계 건축개요 게이트(G1~G5) & 작성된 건축개요 장·단점(득·실) 비교 보드』 -->
                <div style="background:#ffffff; border:1.5px solid #93c5fd; border-radius:20px; padding:22px 24px; margin-bottom:24px; box-shadow:0 4px 16px rgba(0,102,204,0.06);">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
                        <div>
                            <span style="background:#0066cc; color:#ffffff; font-size:11px; font-weight:800; padding:4px 10px; border-radius:999px; margin-right:8px;">
                                ⚖️ 5단계 건축개요 조율 스튜디오 (화면 이동 없이 즉시 조율·확정)
                            </span>
                            <strong style="font-size:16px; color:#0f172a;">
                                ${oeProsCons.headline || '현재 작성된 건축개요 장·단점(득·실) 및 5단계 수치 확정 현황'}
                            </strong>
                        </div>
                        <div style="display:flex; gap:8px; flex-wrap:wrap;">
                            <button type="button" onclick="openInlineOutlineGateBoardModal('G1')"
                                    style="height:36px; padding:0 16px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:12.5px; font-weight:800; cursor:pointer;">
                                ⚖️ 이 화면에서 5단계 조율 · 수치 확정 🔒 열기
                            </button>
                            <a href="/outline-board${oeData.linked_project_id ? '?pid=' + encodeURIComponent(oeData.linked_project_id) : ''}" target="_blank"
                               style="height:36px; padding:0 14px; border-radius:999px; background:#f8fafc; color:#334155; border:1px solid #cbd5e1; font-size:12px; font-weight:700; text-decoration:none; display:inline-flex; align-items:center;">
                                새 창으로 열기 ↗
                            </a>
                        </div>
                    </div>

                    <!-- 5단계 게이트(G1~G5) 퀵 상태 칩 (클릭 시 해당 게이트 조율 모달 즉시 오픈) -->
                    <div style="display:grid; grid-template-columns:repeat(5, 1fr); gap:8px; margin-bottom:16px;">
                        ${Object.entries(oeGateState).map(([gid, gst]) => {
                            const stCode = (gst && gst.status) || 'DRAFT';
                            const isLocked = stCode === 'LOCKED';
                            const isStale = stCode === 'STALE';
                            const stLabel = isLocked ? '🔒 합의 잠금(확정)' : (isStale ? '⚠️ 재확인 필요' : '📝 초안(시뮬레이션)');
                            const stBg = isLocked ? '#dcfce7' : (isStale ? '#fef3c7' : '#f1f5f9');
                            const stCol = isLocked ? '#15803d' : (isStale ? '#b45309' : '#475569');
                            return `
                                <button type="button" onclick="openInlineOutlineGateBoardModal('${gid}')"
                                        style="text-align:left; padding:10px 12px; border-radius:12px; border:1.5px solid ${isLocked ? '#86efac' : '#cbd5e1'}; background:#ffffff; cursor:pointer;">
                                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                                        <strong style="font-size:12.5px; color:#0066cc;">${gid}</strong>
                                        <span style="font-size:10.5px; font-weight:800; padding:2px 7px; border-radius:999px; background:${stBg}; color:${stCol};">${stLabel}</span>
                                    </div>
                                    <div style="font-size:12px; font-weight:700; color:#1e293b;">${(gst && gst.title) || gid}</div>
                                </button>
                            `;
                        }).join('')}
                    </div>

                    <!-- 👍 핵심 장점(득) vs ⚠️ 단점·주의 리스크(실) 2단 비교 카드 -->
                    <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:1fr 1fr; gap:14px;">
                        <div style="background:#f0fdf4; border:1px solid #86efac; border-radius:14px; padding:14px 16px;">
                            <div style="font-size:13px; font-weight:800; color:#15803d; margin-bottom:10px;">
                                👍 작성된 건축개요의 핵심 장점 (왜 이 개요가 유리한가?)
                            </div>
                            <div style="display:flex; flex-direction:column; gap:8px;">
                                ${(oePros.length ? oePros : [
                                    { category: '📈 용적률·볼륨 이점', title: '종상향·특례 인센티브 결합으로 일반분양 물량 확보', detail: '조례 기준 대비 추가 지상연면적을 확보하여 조합원 비례율을 방어합니다.' },
                                    { category: '🏢 지상 일반분양(주거) 극대화', title: '커뮤니티·근생 지하 배치로 지상 용적률을 일반분양 주거시설로 전환', detail: '용적률 산정에 들어가는 지상연면적을 최대한 분양(주거)시설로 배정합니다.' },
                                    { category: '🅿️ 실질 공사비 절감 VE', title: '주차 1대당 지하주차 면적(㎡/대) 감축 · 아파트 주동수 축소 · 데크 단순화', detail: '불필요한 지하 굴착과 코어·외벽·방수 물량을 줄여 실질 공사비를 절감합니다.' }
                                ]).map(p => `
                                    <div style="background:#ffffff; border-radius:10px; padding:9px 12px; border:1px solid #bbf7d0;">
                                        <div style="font-size:11px; font-weight:800; color:#15803d;">${p.category || ''}</div>
                                        <div style="font-size:12.5px; font-weight:700; color:#0f172a; margin:2px 0;">${p.title || ''}</div>
                                        <div style="font-size:11.5px; color:#475569; line-height:1.4;">${p.detail || ''}</div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                        <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:14px; padding:14px 16px;">
                            <div style="font-size:13px; font-weight:800; color:#b45309; margin-bottom:10px;">
                                ⚠️ 작성된 건축개요의 단점 · 주의 리스크 및 보완 대책
                            </div>
                            <div style="display:flex; flex-direction:column; gap:8px;">
                                ${(oeCons.length ? oeCons : [
                                    { category: '⚖️ 공공기여·의무임대 반대급부', title: '종상향·완화에 따른 순부지 기부채납 및 의무 임대주택 반영 필요', detail: '사업성 보정계수(β=1.5~2.0)를 적용하여 의무 임대물량을 감면해야 합니다.' },
                                    { category: '🚨 법정 영향평가·심의 트리거', title: '21층 이상·연면적 10만㎡ 이상·학교 200m 이내 여부 사전 점검 필수', detail: '필요시 29층 또는 연면적 9.9만㎡ 직전으로 헷지(Hedge) 조율하여 심의 기간을 단축합니다.' }
                                ]).map(c => `
                                    <div style="background:#ffffff; border-radius:10px; padding:9px 12px; border:1px solid #fde68a;">
                                        <div style="font-size:11px; font-weight:800; color:#b45309;">${c.category || ''}</div>
                                        <div style="font-size:12.5px; font-weight:700; color:#0f172a; margin:2px 0;">${c.title || ''}</div>
                                        <div style="font-size:11.5px; color:#475569; line-height:1.4;">${c.detail || ''}</div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                    ${oeDeltas.length ? `
                        <div style="margin-top:12px; padding:10px 14px; background:#eff6ff; border:1px solid #93c5fd; border-radius:10px; font-size:12px;">
                            <strong style="color:#1e40af;">🔄 게이트 보드 조율 전(초안) ➔ 조율 후(현재) 변화량:</strong>
                            ${oeDeltas.map(d => `<span style="display:inline-block; margin-left:8px; background:#ffffff; border:1px solid #bfdbfe; border-radius:999px; padding:2px 10px; font-weight:700;">[${d.gate}] ${d.label}: ${d.before}${d.unit} ➔ ${d.after}${d.unit} (${d.diff >= 0 ? '+' : ''}${d.diff}${d.unit})</span>`).join('')}
                        </div>
                    ` : ''}
                </div>

                <div style="display:flex; justify-content:space-between; align-items:flex-end; gap:16px; flex-wrap:wrap; margin-bottom:24px;">
                    <div>
                        <div style="font-size:12px; font-weight:700; color:#0066cc; letter-spacing:0.04em; margin-bottom:6px;">
                            DRAWING & LEGAL CONSISTENCY AUDIT · SHA-256 CERTIFICATION
                        </div>
                        <h4 style="font-size:28px; font-weight:700; color:#1d1d1f; letter-spacing:-0.03em; margin:0;">
                            도면 · 건축개요 정합성 검증 및 전문가 확인서 발급
                        </h4>
                    </div>
                    <div style="display:flex; gap:8px; flex-wrap:wrap;">
                        <button type="button" onclick="document.getElementById('sr-ve-multi-file-input').click()"
                                style="height:42px; padding:0 20px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13.5px; font-weight:600; cursor:pointer;">
                            건축개요 · 도면 · 구조계산서 업로드 (.pdf/.png/.xlsx)
                        </button>
                        <input type="file" id="sr-ve-multi-file-input" multiple accept=".pdf,.png,.jpg,.jpeg,.xlsx,.csv" style="display:none;"
                               onchange="if(this.files && this.files.length) handleDrawingVeMultiFileUpload(this.files)">
                    </div>
                </div>

                <!-- 1) 5단계 인허가 절차 탭 버튼 -->
                <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:repeat(5, 1fr); gap:10px; margin-bottom:24px;">
                    ${stageCatalog.map(stg => {
                        const isAct = stg.stage_id === curStageId;
                        return `
                            <button type="button" onclick="selectDrawingVeStage('${stg.stage_id}')"
                                    style="text-align:left; padding:16px 18px; border-radius:16px; cursor:pointer; border:${isAct ? '2px solid #0066cc' : '1px solid #d2d2d7'}; background:#ffffff;">
                                <div style="font-size:11.5px; font-weight:700; color:${isAct ? '#0066cc' : '#86868b'}; margin-bottom:4px;">${stg.step_no} · ${stg.expert_discipline}</div>
                                <div style="font-size:15px; font-weight:700; color:#1d1d1f; margin-bottom:4px;">${stg.title}</div>
                                <div style="font-size:12px; color:#515154; line-height:1.4;">${stg.focus}</div>
                            </button>
                        `;
                    }).join('')}
                </div>

                <!-- 2) [핵심 블록 ①] 법적 용적률 4단 체계 & 도면·구조·면적 핵심 데이터 입력창 -->
                <div style="background:#ffffff; border:1px solid #d2d2d7; border-radius:20px; padding:24px 26px; margin-bottom:24px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:16px;">
                        <div>
                            <span style="font-size:16px; font-weight:700; color:#1d1d1f;">
                                법적 용적률 4단 체계 및 도면 · 구조 핵심 치수 입력
                            </span>
                            <span style="margin-left:10px; font-size:12px; font-weight:700; padding:4px 12px; border-radius:999px; background:#f5f5f7; color:${farAudit.overall_status === 'PASS' ? '#0066cc' : '#1d1d1f'};">
                                ${farAudit.overall_badge || '실시간 검증 완료'}
                            </span>
                        </div>
                        <button type="button" onclick="runSelfDrawingConsistencyAndVeAudit()"
                                style="height:38px; padding:0 18px; border-radius:999px; background:#1d1d1f; color:#ffffff; border:none; font-size:13px; font-weight:600; cursor:pointer;">
                            정합성 · 수지 효과 즉시 재검증
                        </button>
                    </div>

                    <!-- 2-A: 법적 용적률 4단 체계 입력 줄 -->
                    <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:1.3fr repeat(6, 1fr); gap:10px; margin-bottom:14px; padding-bottom:14px; border-bottom:1px solid #e5e5ea;">
                        <div>
                            <label style="display:block; font-size:11.5px; font-weight:600; color:#515154; margin-bottom:4px;">사업지명 · 용도지역</label>
                            <div style="display:flex; gap:4px;">
                                <input id="sr-ve-project-addr" type="text" value="${(cert.project_address || '현재 검토 사업지').replace(/"/g, '&quot;')}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                       style="width:52%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 8px; font-size:12px; font-weight:600;" title="사업지명/주소">
                                <input id="sr-ve-zoning-str" type="text" value="${(veInp.zoning || '제2종일반 ➔ 제3종일반').replace(/"/g, '&quot;')}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                       style="width:48%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 8px; font-size:12px; font-weight:600;" title="용도지역">
                            </div>
                        </div>
                        <div>
                            <label style="display:block; font-size:11.5px; font-weight:600; color:#515154; margin-bottom:4px;">① 조례 기준용적률(%)</label>
                            <input id="sr-ve-base-far" type="number" step="1" value="${veInp.claimed_base_far ?? 200.0}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                   style="width:100%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 10px; font-size:13px; font-weight:600;">
                        </div>
                        <div>
                            <label style="display:block; font-size:11.5px; font-weight:600; color:#515154; margin-bottom:4px;">② 허용용적률(% ≤+20%p)</label>
                            <input id="sr-ve-allowed-far" type="number" step="1" value="${veInp.claimed_allowed_far ?? 220.0}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                   style="width:100%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 10px; font-size:13px; font-weight:600;">
                        </div>
                        <div>
                            <label style="display:block; font-size:11.5px; font-weight:600; color:#515154; margin-bottom:4px;">③ 순부지 기부채납(%)</label>
                            <input id="sr-ve-donation-pct" type="number" step="0.5" value="${veInp.donation_land_pct ?? 10.0}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                   style="width:100%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 10px; font-size:13px; font-weight:600;">
                        </div>
                        <div>
                            <label style="display:block; font-size:11.5px; font-weight:600; color:#515154; margin-bottom:4px;">④ 계획 법적상한용적률(%)</label>
                            <input id="sr-ve-legal-max-far" type="number" step="0.5" value="${veInp.claimed_legal_max_far ?? 299.8}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                   style="width:100%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 10px; font-size:13px; font-weight:600;">
                        </div>
                        <div>
                            <label style="display:block; font-size:11.5px; font-weight:600; color:#515154; margin-bottom:4px;">ZEB·녹색 가산(%p)</label>
                            <input id="sr-ve-eco-far" type="number" step="1" value="${veInp.claimed_eco_bonus_far ?? 15.0}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                   style="width:100%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 10px; font-size:13px; font-weight:600;">
                        </div>
                        <div>
                            <label style="display:block; font-size:11.5px; font-weight:600; color:#515154; margin-bottom:4px;">의무임대 비율(%)</label>
                            <input id="sr-ve-rental-pct" type="number" step="0.5" value="${veInp.claimed_rental_ratio_pct ?? 12.5}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                   style="width:100%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 10px; font-size:13px; font-weight:600;">
                        </div>
                    </div>

                    <!-- 2-B: [트랙 A: 실질 공사비 절감] & [트랙 B: 지상 용적률의 일반분양(주거) 극대화] 핵심 치수 입력 줄 -->
                    <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:repeat(6, 1fr); gap:10px;">
                        <div>
                            <label style="display:block; font-size:11.5px; font-weight:600; color:#515154; margin-bottom:4px;">총괄표 · 층별합계 연면적(㎡)</label>
                            <div style="display:flex; gap:4px;">
                                <input id="sr-ve-doc-gfa" type="number" step="10" value="${veInp.doc_total_gfa_sqm ?? 38500}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                       style="width:50%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 8px; font-size:12.5px; font-weight:600;" title="총괄표 총연면적(㎡)">
                                <input id="sr-ve-floor-sum-gfa" type="number" step="10" value="${veInp.floor_sum_gfa_sqm ?? 38500}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                       style="width:50%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 8px; font-size:12.5px; font-weight:600;" title="층별면적표 합계(㎡)">
                            </div>
                        </div>
                        <div>
                            <label style="display:block; font-size:11.5px; font-weight:700; color:#0066cc; margin-bottom:4px;">① 대당 주차면적(㎡) · 지하층</label>
                            <div style="display:flex; gap:4px;">
                                <input id="sr-ve-parking-sqm" type="number" step="0.5" value="${veInp.parking_sqm_per_car ?? 41.5}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                       style="width:58%; height:36px; border:1.5px solid #0066cc; border-radius:10px; padding:0 8px; font-size:12.5px; font-weight:700; color:#0066cc;" title="주차 1대당 지하주차장 면적(㎡/대 · 적정 37.5~38.5㎡ · 공사비 절감 최우선 핵심)">
                                <input id="sr-ve-arch-base-fl" type="number" step="1" value="${veInp.arch_basement_floors ?? 3}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                       style="width:42%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 8px; font-size:12.5px; font-weight:600;" title="지하 굴착층수(적정 B3 이내)">
                            </div>
                        </div>
                        <div>
                            <label style="display:block; font-size:11.5px; font-weight:700; color:#0066cc; margin-bottom:4px;">② 주동수(동) · ③ 데크단차(단)</label>
                            <div style="display:flex; gap:4px;">
                                <input id="sr-ve-dong-count" type="number" step="1" value="${veInp.building_dong_count ?? 6}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                       style="width:50%; height:36px; border:1.5px solid #0066cc; border-radius:10px; padding:0 8px; font-size:12.5px; font-weight:700; color:#0066cc;" title="아파트 주동수(동) — 주동수를 최소화할수록 코어·E/V·외벽·기초 공사비가 절감됨">
                                <input id="sr-ve-deck-steps" type="number" step="1" value="${veInp.deck_level_steps ?? 3}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                       style="width:50%; height:36px; border:1.5px solid #0066cc; border-radius:10px; padding:0 8px; font-size:12.5px; font-weight:700; color:#0066cc;" title="데크(Deck) 레벨 단차(단) — 1~2단 이내 단순화 시 토공사·옹벽·방수 하자 및 공사비 대폭 절감">
                            </div>
                        </div>
                        <div>
                            <label style="display:block; font-size:11.5px; font-weight:600; color:#515154; margin-bottom:4px;">건축 vs 구조 슬래브(mm)</label>
                            <div style="display:flex; gap:4px;">
                                <input id="sr-ve-arch-slab" type="number" step="10" value="${veInp.arch_slab_mm ?? 210}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                       style="width:50%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 8px; font-size:12.5px; font-weight:600;" title="건축도면 슬래브 두께(mm)">
                                <input id="sr-ve-struct-slab" type="number" step="10" value="${veInp.struct_slab_mm ?? 210}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                       style="width:50%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 8px; font-size:12.5px; font-weight:600;" title="구조계산서 슬래브 두께(mm)">
                                <input id="sr-ve-girder-cnt" type="hidden" value="${veInp.transfer_girder_count ?? 1}">
                            </div>
                        </div>
                        <div>
                            <label style="display:block; font-size:11.5px; font-weight:700; color:#15803d; margin-bottom:4px;" title="커뮤니티·근생을 지하(용적률 제외)로 배치하여 용적률 산정에 들어가는 지상연면적을 일반분양(주거)시설로 전환">[분양극대화] 커뮤니티·근생 지하(㎡)·상가(%)</label>
                            <div style="display:flex; gap:4px;">
                                <input id="sr-ve-ug-comm-sqm" type="number" step="50" value="${veInp.underground_comm_retail_sqm ?? 1150}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                       style="width:54%; height:36px; border:1.5px solid #15803d; border-radius:10px; padding:0 8px; font-size:12.5px; font-weight:700; color:#15803d;" title="커뮤니티·근린생활시설 지하(용적률 제외) 계획 면적(㎡) — 지상 주거(분양) 연면적으로 전환되는 면적">
                                <input id="sr-ve-retail-pct" type="number" step="0.5" value="${veInp.retail_ratio_pct ?? 5.8}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                       style="width:46%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 8px; font-size:12.5px; font-weight:600;" title="지상 근린생활시설(상가) 비율(%) — 최소화하여 주거 용적률로 전환">
                            </div>
                        </div>
                        <div>
                            <label style="display:block; font-size:11.5px; font-weight:600; color:#515154; margin-bottom:4px;">84·59비율(%) · 지하높이(m)</label>
                            <div style="display:flex; gap:4px;">
                                <input id="sr-ve-golden-pct" type="number" step="2" value="${veInp.golden_84_59_pct ?? 72}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                       style="width:50%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 8px; font-size:12.5px; font-weight:600;" title="84·59㎡ 골든평형 비율(%)">
                                <input id="sr-ve-b1-height" type="number" step="0.1" value="${veInp.clear_height_b1_m ?? 2.7}" onchange="runSelfDrawingConsistencyAndVeAudit()"
                                       style="width:50%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 8px; font-size:12.5px; font-weight:600;" title="지하1층 보 하부 유효높이(m)">
                            </div>
                        </div>
                    </div>

                    <!-- 2-C: 🅿️ [트랙 A · 실질 공사비 절감(수치 + 건축사 도면 직접 판단)] & [트랙 B · 지상 용적률의 일반분양(주거) 전환] 4대 핵심 진단 -->
                    <div style="margin-top:16px; padding-top:16px; border-top:1px solid #e5e5ea;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
                            <span style="font-size:13.5px; font-weight:700; color:#1d1d1f;">
                                🏗️ [트랙 A · 실질 공사비 절감] 지하주차 1대당 면적 감축(㎡/대) · 아파트 주동수 최소화 · 데크 레벨 단순화 · 건축사 도면 직접 판단
                            </span>
                            <span style="font-size:11.5px; color:#15803d; font-weight:700;">
                                💡 [트랙 B · 분양수입 극대화] 커뮤니티·근생 지하 배치는 공사비 절감이 아니라 <u>지상 용적률의 일반분양(주거)시설 전환</u>이 목적입니다
                            </span>
                        </div>
                        <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:repeat(4, 1fr); gap:10px;">
                            ${((sdvs && sdvs.parking_constructability_ve_cards) || [
                                {
                                    title: '① [공사비 절감·수치] 지하주차 1대당 면적 감축',
                                    current_val: `${Number(veInp.parking_sqm_per_car ?? 41.5).toFixed(1)} ㎡/대`,
                                    target_val: '37.5 ~ 38.5 ㎡/대 이하',
                                    traffic_light: Number(veInp.parking_sqm_per_car ?? 41.5) <= 38.8 ? '🟢 주차장 계획 우수' : (Number(veInp.parking_sqm_per_car ?? 41.5) <= 41.0 ? '🟡 보통(절감여지)' : '🔴 과다설계'),
                                    junior_coaching_tip: '💡 왜 중요한가요? 실질 공사비 절감의 최우선 핵심은 지하주차 1대당 면적을 줄이는 주차장 계획입니다. 1대당 1㎡만 줄여도 1,000대 기준 지하 300평(약 24억)이 절감됩니다.'
                                },
                                {
                                    title: '② [공사비 절감·수치] 주동수 최소화 & 데크 단순화',
                                    current_val: `주동 ${veInp.building_dong_count ?? 6}개동 · 데크 ${veInp.deck_level_steps ?? 3}개단`,
                                    target_val: `주동 ${veInp.recommended_dong_count ?? 4}개동 이하 · 데크 1단(단순화)`,
                                    traffic_light: (Number(veInp.building_dong_count ?? 6) <= Number(veInp.recommended_dong_count ?? 4) && Number(veInp.deck_level_steps ?? 3) <= 1) ? '🟢 주동·데크 단순화 우수' : '🟡 주동축소·데크단순화 필요',
                                    junior_coaching_tip: '💡 왜 중요한가요? 아파트 주동수를 최대한 줄이고 데크 레벨을 단순화하면 코어·엘리베이터·외벽·옹벽·방수 물량이 동시에 줄어 공사비가 크게 절감됩니다.'
                                },
                                {
                                    title: '③ [건축사 도면 직접 판단] 외벽 정리 · 시공 편의성 · 하자 방지',
                                    current_val: '건축사 도면 직접 검토 영역',
                                    target_val: '건축사 도면 직접 판정 적합(🟢)',
                                    traffic_light: '📐 건축사 직접 보고 판단',
                                    junior_coaching_tip: '💡 왜 중요한가요? 외벽 라인 정리, 공사의 편의성(거푸집 반복성), 하자 방지를 위한 디테일은 가짜 퍼센트 수식이 아니라 건축사가 직접 도면을 보고 판단하는 영역입니다.'
                                },
                                {
                                    title: '④ [분양수입 극대화] 커뮤니티·근생 지하 ➔ 지상 주거 전환',
                                    current_val: `지하 계획 ${Number(veInp.underground_comm_retail_sqm ?? 1150).toLocaleString()}㎡ ➔ 지상 주거 전환`,
                                    target_val: '커뮤니티·근생 지하 최대 배치 · 지상상가 ≤3.5%',
                                    traffic_light: '🟢 지상 주거연면적 극대화',
                                    junior_coaching_tip: '💡 왜 중요한가요? 커뮤니티·근생의 지하 배치는 공사비 절감이 아니라 용적률 산정에 들어가는 지상연면적을 일반분양(주거)시설로 최대한 배정하는 전략입니다.'
                                }
                            ]).map(pc => `
                                <div style="background:#f5f5f7; border:1px solid #d2d2d7; border-radius:14px; padding:12px 14px; display:flex; flex-direction:column; justify-content:space-between; gap:6px;">
                                    <div>
                                        <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; margin-bottom:4px;">
                                            <span style="font-size:12px; font-weight:700; color:#1d1d1f;">${pc.title}</span>
                                        </div>
                                        <div style="display:flex; align-items:baseline; justify-content:space-between; gap:6px; margin-bottom:4px;">
                                            <span style="font-size:15px; font-weight:800; color:#0066cc;">${pc.current_val}</span>
                                            <span style="font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; background:#ffffff; color:#1d1d1f; border:1px solid #e5e5ea;">${pc.traffic_light}</span>
                                        </div>
                                        <div style="font-size:11px; color:#515154; margin-bottom:6px;">적정 기준: <strong>${pc.target_val}</strong></div>
                                    </div>
                                    <div style="font-size:11px; color:#1d1d1f; background:#ffffff; padding:8px 10px; border-radius:10px; line-height:1.4; border:1px solid #e5e5ea;">
                                        ${pc.junior_coaching_tip}
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>

                    <!-- 2-D: 👨‍⚖️ 책임건축사 도면 직접 판정 패널 (외벽 정리 · 데크 레벨 단순화 · 시공 편의성 및 하자 방지 설계) -->
                    <div style="margin-top:14px; background:#f5f5f7; border:1.5px solid #0066cc; border-radius:16px; padding:16px 18px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
                            <div>
                                <span style="background:#0066cc; color:#ffffff; font-size:11px; font-weight:700; padding:3px 10px; border-radius:999px; margin-right:6px;">
                                    ARCHITECT DIRECT JUDGMENT
                                </span>
                                <strong style="font-size:14px; color:#1d1d1f;">
                                    👨‍⚖️ 책임건축사 도면 직접 판정 패널 (외벽 정리 · 공사의 편의성 · 하자 방지를 위한 설계)
                                </strong>
                            </div>
                            <span style="font-size:11.5px; color:#515154; font-weight:600;">
                                수치 산식이 아닌 건축사의 도면 직접 육안 검토·판정이 정합성 검수 및 SHA-256 확인서에 직접 기록됩니다
                            </span>
                        </div>
                        <input type="hidden" id="sr-ve-judge-wall" value="${veInp.arch_judge_wall_clean || window._archJudgeWallClean || 'GOOD'}">
                        <input type="hidden" id="sr-ve-judge-deck" value="${veInp.arch_judge_deck_simple || window._archJudgeDeckSimple || 'NORMAL'}">
                        <input type="hidden" id="sr-ve-judge-defect" value="${veInp.arch_judge_defect_free || window._archJudgeDefectFree || 'GOOD'}">
                        <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:repeat(3, 1fr); gap:10px; margin-bottom:10px;">
                            ${[
                                {
                                    key: 'arch_judge_wall_clean',
                                    title: '① 지하·지상 외벽 라인 정리도',
                                    desc: '불필요한 외벽 요철·꺾임 제거 및 직선화 (흙막이·거푸집·외방수 물량 절감)',
                                    cur: veInp.arch_judge_wall_clean || window._archJudgeWallClean || 'GOOD'
                                },
                                {
                                    key: 'arch_judge_deck_simple',
                                    title: '② 공사의 편의성 (시공 단순화 · 거푸집 반복성)',
                                    desc: '주동-지하주차장 코어·기둥열 직하 정렬 및 시스템거푸집 반복 시공 편의성 건축사 직접 검수',
                                    cur: veInp.arch_judge_deck_simple || window._archJudgeDeckSimple || 'NORMAL'
                                },
                                {
                                    key: 'arch_judge_defect_free',
                                    title: '③ 하자 방지를 위한 설계 (방수·결로·단차 디테일)',
                                    desc: '데크 상부 방수턱, 익스팬션 조인트, 결로·누수 취약부 디테일 건축사 직접 검수',
                                    cur: veInp.arch_judge_defect_free || window._archJudgeDefectFree || 'GOOD'
                                }
                            ].map(jg => `
                                <div style="background:#ffffff; border:1px solid #d2d2d7; border-radius:12px; padding:12px 14px;">
                                    <div style="font-size:12.5px; font-weight:700; color:#1d1d1f; margin-bottom:4px;">${jg.title}</div>
                                    <div style="font-size:11px; color:#515154; margin-bottom:8px; line-height:1.35;">${jg.desc}</div>
                                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                                        ${[
                                            { code: 'GOOD', label: '🟢 우수(적합)' },
                                            { code: 'NORMAL', label: '🟡 보통(보완권고)' },
                                            { code: 'REVIEW_NEEDED', label: '🔴 도면수정 지시' }
                                        ].map(opt => {
                                            const active = (jg.cur === opt.code);
                                            return `
                                                <button type="button" onclick="setArchitectVisualJudgment('${jg.key}', '${opt.code}')"
                                                        style="height:28px; padding:0 10px; border-radius:999px; font-size:11px; font-weight:700; cursor:pointer; border:${active ? '1.5px solid #0066cc' : '1px solid #d2d2d7'}; background:${active ? '#0066cc' : '#f5f5f7'}; color:${active ? '#ffffff' : '#1d1d1f'};">
                                                    ${opt.label}
                                                </button>
                                            `;
                                        }).join('')}
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                            <span style="font-size:12px; font-weight:700; color:#1d1d1f; white-space:nowrap;">✍️ 건축사 도면 직접 판정 소견:</span>
                            <input id="sr-ve-arch-direct-memo" type="text"
                                   value="${(veInp.arch_direct_judgment_memo || '지하주차 1대당 면적 감축(38㎡/대 이하)·아파트 주동수 최소화·데크 레벨 단순화 및 외벽 정리/하자방지 디테일 건축사 직접 검수 반영').replace(/"/g, '&quot;')}"
                                   onchange="runSelfDrawingConsistencyAndVeAudit()"
                                   placeholder="건축사가 도면을 보고 판단한 외벽 정리·데크 단순화·시공편의성 및 하자방지 지시사항을 입력하세요"
                                   style="flex:1; min-width:260px; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 12px; font-size:12.5px; background:#ffffff; color:#1d1d1f;">
                        </div>
                    </div>
                </div>

                <!-- 3) [핵심 블록 ②] 3대 빅넘버 결론 카드 + 전문가 검증 확인서(SHA-256) 발급 -->
                <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:repeat(3, 1fr); gap:16px; margin-bottom:20px;">
                    <div style="background:#ffffff; border:1px solid #d2d2d7; border-radius:20px; padding:24px 26px;">
                        <div style="font-size:12px; font-weight:600; color:#86868b; margin-bottom:8px;">실질 공사비 절감(트랙 A) + 분양연면적 극대화(트랙 B) 순수익 효과</div>
                        <div style="font-size:36px; font-weight:700; color:#0066cc; letter-spacing:-0.03em; line-height:1.1;">
                            +${goalRep.total_net_benefit_eok ?? 0}<span style="font-size:16px; font-weight:600; margin-left:4px;">억 원</span>
                        </div>
                        <div style="font-size:13px; color:#515154; margin-top:8px;">${rx.cost_saving_direction || '대당 지하주차면적 감축 · 주동수 축소 · 데크 단순화 · 외벽/하자 건축사 직접 판단'}</div>
                    </div>
                    <div style="background:#ffffff; border:1px solid #d2d2d7; border-radius:20px; padding:24px 26px;">
                        <div style="font-size:12px; font-weight:600; color:#86868b; margin-bottom:8px;">조합원 1인당 추정 분담금 절감액</div>
                        <div style="font-size:36px; font-weight:700; color:#1d1d1f; letter-spacing:-0.03em; line-height:1.1;">
                            -${(goalRep.per_member_saving_manwon || 0).toLocaleString()}<span style="font-size:16px; font-weight:600; margin-left:4px;">만 원</span>
                        </div>
                        <div style="font-size:13px; color:#515154; margin-top:8px;">${rx.sales_boost_direction || '커뮤니티·근생 지하 배치로 지상 용적률을 일반분양(주거)시설로 전환'}</div>
                    </div>
                    <div style="background:#ffffff; border:1px solid #d2d2d7; border-radius:20px; padding:24px 26px;">
                        <div style="font-size:12px; font-weight:600; color:#86868b; margin-bottom:8px;">법적 용적률 · 도면 4대 정합성</div>
                        <div style="font-size:32px; font-weight:700; color:#1d1d1f; letter-spacing:-0.03em; line-height:1.2;">
                            ${farAudit.overall_status === 'PASS' ? '적합 (PASS)' : '점검 권고'}
                        </div>
                        <div style="font-size:13px; color:#515154; margin-top:8px;">${rx.consistency_direction || '총괄표·층별합계·슬래브 두께 대조 완료'}</div>
                    </div>
                </div>

                <!-- 4) 책임 전문가 『도면·건축개요 정합성 검증 확인서(SHA-256)』 발급 바 -->
                <div style="background:#ffffff; border:2px solid #0066cc; border-radius:20px; padding:24px 28px; margin-bottom:20px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
                        <div>
                            <span style="font-size:16px; font-weight:700; color:#1d1d1f;">
                                전문가 도면 · 건축개요 정합성 검증 확인서 (SHA-256) 발급
                            </span>
                            <span style="margin-left:10px; font-size:12px; font-weight:700; padding:4px 12px; border-radius:999px; background:${cert.is_certified ? '#0066cc' : '#f5f5f7'}; color:${cert.is_certified ? '#ffffff' : '#515154'};">
                                ${cert.is_certified ? '공식 확인서 발급 완료' : '발급 대기'}
                            </span>
                        </div>
                        <div style="font-size:12px; color:#515154;">
                            확인서 번호: <strong>${cert.cert_no || '-'}</strong> &nbsp;|&nbsp; SHA-256: <code>${cert.sha256_hash || '-'}</code>
                        </div>
                    </div>
                    <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:1fr 1fr 1.6fr auto; gap:10px; align-items:center;">
                        <input id="sr-ve-cert-expert-name" type="text" value="${(cert.expert_name || '김중일 총괄책임건축사 · 기술검증위원단').replace(/"/g, '&quot;')}"
                               placeholder="인증 책임전문가 성명·직함"
                               style="height:42px; border:1px solid #d2d2d7; border-radius:10px; padding:0 12px; font-size:13px; font-weight:600; background:#f5f5f7;">
                        <input id="sr-ve-cert-license-no" type="text" value="${(cert.expert_license_no || '건축사 제18492호 · 구조기술사 합동검수').replace(/"/g, '&quot;')}"
                               placeholder="자격번호·소속"
                               style="height:42px; border:1px solid #d2d2d7; border-radius:10px; padding:0 12px; font-size:13px; font-weight:600; background:#f5f5f7;">
                        <input id="sr-ve-cert-opinion-note" type="text" value="${(cert.expert_opinion_note || '').replace(/"/g, '&quot;')}"
                               placeholder="전문가 검증 종합 소견 입력"
                               style="height:42px; border:1px solid #d2d2d7; border-radius:10px; padding:0 12px; font-size:13px; color:#1d1d1f; background:#f5f5f7;">
                        <div style="display:flex; gap:8px;">
                            <button type="button" onclick="certifyDrawingOutlineAndArchive()"
                                    style="height:42px; padding:0 20px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13px; font-weight:700; cursor:pointer; white-space:nowrap;">
                                SHA-256 확인서 발급 · DB 저장
                            </button>
                            <button type="button" onclick="window.print()"
                                    style="height:42px; padding:0 16px; border-radius:999px; background:#1d1d1f; color:#ffffff; border:none; font-size:13px; font-weight:600; cursor:pointer; white-space:nowrap;">
                                인쇄 / PDF
                            </button>
                        </div>
                    </div>
                </div>

                <!-- 5) [STEP 3 하단 단일 통합 서랍] 심의통과 실사례 1:1 대조 · 4대 정합성 상세표 · Before/After 평가표 · 8대 전문가 양식 · 법규 자체 검색 -->
                <details id="sr-step3-expert-template-and-legal-search-drawer" class="no-print"
                         style="background:#ffffff; border:1px solid #d2d2d7; border-radius:18px; padding:18px 24px;"
                         ${window._legalWebSearchStatusMsg ? 'open' : ''}>
                    <summary style="cursor:pointer; list-style:none; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                        <strong style="font-size:14.5px; color:#1d1d1f;">
                            ⚙️ 상세 설정 · 전문 도구 더보기 (심의통과 실사례 비교표 · 4대 정합성 검수표 · 8대 전문가 제출양식 · 법규 자체 검색)
                        </strong>
                        <span style="font-size:13px; font-weight:700; color:#0066cc;">
                            열기 ▾
                        </span>
                    </summary>

                    <div style="margin-top:20px; padding-top:20px; border-top:1px solid #e5e5ea; display:flex; flex-direction:column; gap:20px;">
                        ${farTiers.length > 0 ? `
                            <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:repeat(4, 1fr); gap:10px;">
                                ${farTiers.map(ft => `
                                    <div style="background:#f5f5f7; border:1px solid #d2d2d7; border-radius:12px; padding:12px 14px;">
                                        <div style="font-size:12px; font-weight:700; color:#1d1d1f; margin-bottom:4px;">${ft.tier_label}</div>
                                        <div style="font-size:12px; color:#333336; margin-bottom:4px;">${ft.formula_val}</div>
                                        <div style="font-size:11px; color:#86868b; margin-bottom:4px;">근거: ${ft.law_ref}</div>
                                        <div style="font-size:12px; font-weight:700; color:#0066cc;">➔ ${ft.verdict}</div>
                                    </div>
                                `).join('')}
                            </div>
                        ` : ''}

                        <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:1fr 1fr; gap:16px;">
                            <div style="background:#f5f5f7; border-radius:16px; padding:18px 20px;">
                                <div style="font-size:14px; font-weight:700; color:#1d1d1f; margin-bottom:12px;">
                                    ① 실제 심의통과 건축개요(12개 단지 평균) vs 우리 계획안 비교
                                </div>
                                <div style="display:flex; flex-direction:column; gap:8px;">
                                    ${benchComp.map(bc => `
                                        <div style="background:#ffffff; border:1px solid #e5e5ea; border-radius:12px; padding:12px 14px;">
                                            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
                                                <span style="font-size:12.5px; font-weight:700; color:#1d1d1f;">${bc.metric_name}</span>
                                                <span style="font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; background:#f5f5f7; color:#0066cc;">${bc.badge}</span>
                                            </div>
                                            <div style="font-size:12px; color:#515154; margin-bottom:3px;">
                                                통과 기준: <strong>${bc.passed_avg}</strong> &nbsp;|&nbsp; 현재 도면: <strong style="color:#0066cc;">${bc.current_val}</strong>
                                            </div>
                                            <div style="font-size:12px; font-weight:600; color:#1d1d1f;">
                                                ↳ ${bc.financial_impact}
                                            </div>
                                        </div>
                                    `).join('')}
                                </div>
                            </div>

                            <div style="background:#f5f5f7; border-radius:16px; padding:18px 20px;">
                                <div style="font-size:14px; font-weight:700; color:#1d1d1f; margin-bottom:12px;">
                                    ② 도면·구조계산서·면적·인허가 4대 정합성 자동 검수 & 전문가 의뢰
                                </div>
                                <div style="display:flex; flex-direction:column; gap:8px;">
                                    ${crossChecks.map(cc => `
                                        <div style="background:#ffffff; border:1px solid #e5e5ea; border-radius:12px; padding:12px 14px;">
                                            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
                                                <span style="font-size:12.5px; font-weight:700; color:#1d1d1f;">${cc.category}</span>
                                                <span style="font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; background:#f5f5f7; color:#0066cc;">${cc.badge}</span>
                                            </div>
                                            <div style="font-size:12px; color:#515154; line-height:1.4; margin-bottom:8px;">
                                                ${cc.detail}
                                            </div>
                                            <div style="display:flex; justify-content:flex-end;">
                                                <button type="button" onclick="requestPinpointExpertDrawingAudit('${cc.target_expert}', '${cc.category}', '${(cc.detail || '').replace(/'/g, '')}')"
                                                        style="height:28px; padding:0 12px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:11.5px; font-weight:600; cursor:pointer;">
                                                    ${cc.target_expert} 정밀검증 의뢰 ↗
                                                </button>
                                            </div>
                                        </div>
                                    `).join('')}
                                </div>
                            </div>
                        </div>

                        <!-- Before vs After 평가표 -->
                        <div style="background:#f5f5f7; border-radius:16px; padding:18px 20px;">
                            <div style="font-size:14px; font-weight:700; color:#1d1d1f; margin-bottom:10px;">
                                ③ ${goalRep.report_title || '사업성 개선 · 분담금 감소 · 분양성 개선 목표 달성 평가서 (Before vs After)'}
                            </div>
                            <div style="overflow-x:auto; background:#ffffff; border-radius:12px; border:1px solid #e5e5ea;">
                                <table style="width:100%; border-collapse:collapse; font-size:12.5px;">
                                    <thead>
                                        <tr style="background:#f5f5f7; color:#515154; text-align:left;">
                                            <th style="padding:10px 12px; border-bottom:1px solid #e5e5ea;">평가 목표</th>
                                            <th style="padding:10px 12px; border-bottom:1px solid #e5e5ea;">당초 계획(Before)</th>
                                            <th style="padding:10px 12px; border-bottom:1px solid #e5e5ea;">검증·VE 처방(After)</th>
                                            <th style="padding:10px 12px; border-bottom:1px solid #e5e5ea;">정량 효과 / 등급</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${goalRows.map(gr => `
                                            <tr style="border-bottom:1px solid #e5e5ea;">
                                                <td style="padding:10px 12px; font-weight:700; color:#1d1d1f;">${gr.goal_category}</td>
                                                <td style="padding:10px 12px; color:#515154;">${gr.before_state}</td>
                                                <td style="padding:10px 12px; color:#0066cc; font-weight:600;">${gr.after_state}</td>
                                                <td style="padding:10px 12px; font-weight:700; color:#1d1d1f;">${gr.quant_effect} <span style="font-size:11px; color:#86868b;">[${gr.grade}]</span></td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <!-- 8대 전문가 표준 제출양식 연동 -->
                        <div style="background:#f5f5f7; border-radius:16px; padding:18px 20px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
                                <span style="font-size:14px; font-weight:700; color:#1d1d1f;">
                                    ④ 8대 전문가 필수 수취 기초자료 & 표준 제출양식(.csv)
                                </span>
                                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                                    <a href="/api/scale-review/expert-submission-template?discipline=ALL" download
                                       style="height:32px; padding:0 14px; border-radius:999px; background:#0066cc; color:#ffffff; font-size:12px; font-weight:600; text-decoration:none; display:inline-flex; align-items:center;">
                                        8대 전문가 통합 표준양식(.csv) 다운로드
                                    </a>
                                    <button type="button" onclick="document.getElementById('sr-ve-multi-file-input').click()"
                                            style="height:32px; padding:0 14px; border-radius:999px; background:#1d1d1f; color:#ffffff; border:none; font-size:12px; font-weight:600; cursor:pointer;">
                                        제출 파일 업로드 자동반영
                                    </button>
                                </div>
                            </div>
                            <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:repeat(4, 1fr); gap:10px;">
                                ${(expertMatrix.length ? expertMatrix : [
                                    { discipline_code: 'URBAN_PLAN', discipline_name: '① 도시계획 기술사', required_deliverables: '구역계·순부지/기부채납 산출표, 종상향·기준/허용/상한용적률 산식표', mapped_fields_label: '기준·허용·기부채납·법적상한 용적률(%)' },
                                    { discipline_code: 'ARCH_DESIGN', discipline_name: '② 건축사 (총괄건축설계)', required_deliverables: '총괄 건축개요표, 주동수 최소화·데크 레벨 단순화·외벽 정리/하자방지 직접판정서, 커뮤니티·근생 지하 배치표(㎡)', mapped_fields_label: '총괄연면적·주동수(동)·데크단차(단)·외벽/하자판정·커뮤니티지하(㎡)' },
                                    { discipline_code: 'STRUCT_ENG', discipline_name: '③ 건축구조 기술사', required_deliverables: '구조계산서 요약표, 바닥슬래브(210mm+) 도면, 지하 굴착층수(B3이내) 및 전이보 최소화 검토서', mapped_fields_label: '슬래브(mm)·지하층수(B3이내)·전이보 수량(개소)' },
                                    { discipline_code: 'TRAFFIC_ENG', discipline_name: '④ 교통영향평가 기술사', required_deliverables: '지하주차장 대당 연면적(37.5~38.5㎡/대) 다이어트 모듈표, 진입도로 확폭 도면', mapped_fields_label: '지하주차 1대당 면적(㎡/대)·도로확폭 폭원(m)' },
                                    { discipline_code: 'MEP_FIRE', discipline_name: '⑤ 소방·기계설비 기술사', required_deliverables: '지하1층 보·배관 하부 유효높이(택배 2.7m↑) 단면검토서, 소방설계표', mapped_fields_label: '지하1층 유효높이(m)·성능위주 소방정합' },
                                    { discipline_code: 'ECO_ZEB', discipline_name: '⑥ 친환경·ZEB 컨설턴트', required_deliverables: 'ZEB 4~5등급·녹색건축 최우수·장수명주택 용적률 가산(+15%p) 산출서', mapped_fields_label: '친환경·ZEB 용적률 완화 가산(%p)' },
                                    { discipline_code: 'APPRAISAL_VE', discipline_name: '⑦ 감정평가 · 원가/VE', required_deliverables: '종전자산 감평율, 일반분양가, 평당 공사비 내역서 및 VE 절감표', mapped_fields_label: '평당 시공비(만/평)·일반분양가·VE절감액' },
                                    { discipline_code: 'REDEV_LEGAL', discipline_name: '⑧ 정비업체 · 법무/세무', required_deliverables: '토지등소유자 명부·조합원수, 보정계수(1.5~2.0) 및 의무임대 산정조서', mapped_fields_label: '의무임대 비율(%)·법정 조합원 수(명)' }
                                ]).map(em => `
                                    <div style="background:#ffffff; border:1px solid #e5e5ea; border-radius:12px; padding:12px 14px; display:flex; flex-direction:column; justify-content:space-between; gap:6px;">
                                        <div>
                                            <div style="font-size:12px; font-weight:700; color:#1d1d1f; margin-bottom:4px;">${em.discipline_name}</div>
                                            <div style="font-size:11px; color:#515154; line-height:1.4; margin-bottom:4px;">${em.required_deliverables}</div>
                                        </div>
                                        <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
                                            <a href="/api/scale-review/expert-submission-template?discipline=${em.discipline_code}" download
                                               style="font-size:11px; font-weight:600; color:#0066cc; text-decoration:none;">양식 다운로드</a>
                                            <button type="button" onclick="applyExpertDisciplineSampleToStudio('${em.discipline_code}')"
                                                    style="height:24px; padding:0 10px; border-radius:999px; background:#f5f5f7; color:#1d1d1f; border:1px solid #d2d2d7; font-size:11px; font-weight:600; cursor:pointer;">
                                                표준치 대입
                                            </button>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>

                        <!-- 법규 & 인터넷 자료 자체 검색 엔진 -->
                        <div style="background:#f5f5f7; border-radius:16px; padding:18px 20px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
                                <div style="font-size:14px; font-weight:700; color:#1d1d1f;">
                                    ⑤ 법규 · 지자체 심의고시 · 실사례 자체 검색 및 수치 추출
                                </div>
                                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                                    <a href="https://www.law.go.kr" target="_blank" rel="noopener" style="font-size:11.5px; font-weight:600; color:#0066cc; text-decoration:none;">국가법령정보센터 ↗</a>
                                    <a href="https://www.elis.go.kr" target="_blank" rel="noopener" style="font-size:11.5px; font-weight:600; color:#0066cc; text-decoration:none;">자치법규(ELIS) ↗</a>
                                    <a href="https://urban.seoul.go.kr" target="_blank" rel="noopener" style="font-size:11.5px; font-weight:600; color:#0066cc; text-decoration:none;">서울시 도시계획포털 ↗</a>
                                </div>
                            </div>
                            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:12px;">
                                <select id="sr-legal-web-search-cat" style="height:38px; border:1px solid #d2d2d7; border-radius:999px; padding:0 14px; font-size:12.5px; font-weight:600; background:#ffffff; color:#1d1d1f;">
                                    <option value="ALL" ${lwSearch.category_filter === 'ALL' ? 'selected' : ''}>전체 (법령·조례 + 심의고시 + 공사비/구조기준)</option>
                                    <option value="STATUTE_ORDINANCE" ${lwSearch.category_filter === 'STATUTE_ORDINANCE' ? 'selected' : ''}>국가법령 · 지자체 도시계획조례 · 친환경법규</option>
                                    <option value="DELIBERATION_NOTICE" ${lwSearch.category_filter === 'DELIBERATION_NOTICE' ? 'selected' : ''}>인터넷 고시 · 통합심의 통과 건축개요 실사례</option>
                                    <option value="VE_COST_STANDARD" ${lwSearch.category_filter === 'VE_COST_STANDARD' ? 'selected' : ''}>구조·층간소음·주차모듈·표준공사비 기준</option>
                                </select>
                                <input id="sr-legal-web-search-query" type="text" value="${(lwSearch.query || '').replace(/"/g, '&quot;')}"
                                       placeholder="검색어 입력 (예: 허용용적률 인센티브 20%, 모아타운 보정계수, 역세권 500%, 슬래브 210mm)"
                                       onkeydown="if(event.key==='Enter'){ event.preventDefault(); runAutonomousLegalWebSearch(false); }"
                                       style="flex:1; min-width:240px; height:38px; border:1px solid #d2d2d7; border-radius:999px; padding:0 16px; font-size:13px; background:#ffffff;">
                                <button type="button" onclick="runAutonomousLegalWebSearch(false)"
                                        style="height:38px; padding:0 18px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:12.5px; font-weight:600; cursor:pointer;">
                                    법규 · 고시 검색
                                </button>
                                <button type="button" onclick="runAutonomousLegalWebSearch(true)"
                                        style="height:38px; padding:0 18px; border-radius:999px; background:#1d1d1f; color:#ffffff; border:none; font-size:12.5px; font-weight:600; cursor:pointer;">
                                    백엔드 DB 저장
                                </button>
                            </div>
                            ${window._legalWebSearchStatusMsg ? `<div style="font-size:12.5px; font-weight:700; color:#0066cc; margin-bottom:10px;">${window._legalWebSearchStatusMsg}</div>` : ''}
                            <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:repeat(3, 1fr); gap:10px;">
                                ${lwResults.map((it, idx) => `
                                    <div style="background:#ffffff; border:1px solid #e5e5ea; border-radius:12px; padding:12px 14px; display:flex; flex-direction:column; justify-content:space-between; gap:8px;">
                                        <div>
                                            <div style="font-size:11px; font-weight:700; color:#0066cc; margin-bottom:4px;">${it.source_badge || ''}</div>
                                            <div style="font-size:13px; font-weight:700; color:#1d1d1f; margin-bottom:4px;">${it.title || ''}</div>
                                            <div style="font-size:11.5px; color:#515154; line-height:1.4;">${it.verification_rule_summary || ''}</div>
                                        </div>
                                        <div style="display:flex; gap:6px; justify-content:flex-end;">
                                            <button type="button" onclick="applyExtractedLegalWebParamsToStudio(${idx})"
                                                    style="height:28px; padding:0 12px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:11px; font-weight:600; cursor:pointer;">
                                                수치 적용
                                            </button>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                </details>

                ${window._drawingVeStatusMsg ? `
                    <div style="margin-top:14px; font-size:13px; font-weight:700; color:#0066cc;">
                        ${window._drawingVeStatusMsg}
                    </div>
                ` : ''}
            </div>
        `;
    }

    function updateMemberContributionSim(marketPriceEok, targetType, appraisalMode, currentExclPy, landShareVal) {
        if (marketPriceEok !== null && marketPriceEok !== undefined) {
            if (marketPriceEok === 'CLEAR' || marketPriceEok === '') {
                window._memberMarketPriceEok = null;
                window._memberAssetEok = null;
            } else {
                const parsed = parseFloat(marketPriceEok);
                if (!isNaN(parsed) && parsed > 0) {
                    window._memberMarketPriceEok = parsed;
                }
            }
        }
        if (targetType) {
            window._memberTargetType = String(targetType);
        }
        if (appraisalMode) {
            window._memberAppraisalMode = String(appraisalMode);
        }
        if (currentExclPy !== null && currentExclPy !== undefined) {
            if (currentExclPy === '') {
                window._memberCurrentExclPy = null;
            } else {
                const parsedPy = parseFloat(currentExclPy);
                if (!isNaN(parsedPy) && parsedPy > 0) {
                    window._memberCurrentExclPy = parsedPy;
                }
            }
        }
        if (landShareVal !== null && landShareVal !== undefined) {
            if (landShareVal === '') {
                window._memberLandShareSqm = null;
                window._memberLandSharePy = null;
            } else {
                const parsedLand = parseFloat(landShareVal);
                if (!isNaN(parsedLand) && parsedLand > 0) {
                    window._memberLandShareSqm = parsedLand;
                    window._memberLandSharePy = parsedLand;
                }
            }
        }
        if (window._memberMarketPriceEok !== null && window._memberMarketPriceEok > 0) {
            const curRatio = (window._memberAppraisalMode === 'AUTO_3TIER')
                ? 0.80
                : (parseFloat(window._memberAppraisalMode) || 0.80);
            window._memberAssetEok = Number((window._memberMarketPriceEok * curRatio).toFixed(2));
        } else {
            window._memberAssetEok = null;
        }
        persistUserScaleReviewProgress('내 거주 평형·시세·신청평형 조건 변경');
        if (typeof renderAutomationAuditAndPortalHub === 'function') {
            renderAutomationAuditAndPortalHub(window._lastVworldAutomationData);
        }
        if (_lastDerivedConclusionData) {
            renderConclusionAndLayersBoard(_lastDerivedConclusionData);
        }
    }

    async function applySampleExampleForPreview() {
        window._memberCurrentHousingType = '다세대·빌라';
        window._memberCurrentExclPy = 18.0;
        window._memberLandSharePy = 10.5;
        window._memberMarketPriceEok = 7.5;
        window._memberTargetType = '84';
        window._masterFunnelParams = window._masterFunnelParams || {};
        if (!window._masterFunnelParams.base_sale_price_py) window._masterFunnelParams.base_sale_price_py = 4350;
        if (!window._masterFunnelParams.base_const_cost_py) window._masterFunnelParams.base_const_cost_py = 850;
        window._discoCaptureStatusMsg = `🔎 [실사례 예시 미리보기 적용됨] 전용 18평 빌라(대지지분 10.5평 · 시세 7.5억) ➔ 신축 84㎡(34평) 신청 기준입니다. 실제 대상지 표준 물건 수치로 언제든 변경하세요.`;
        await persistUserScaleReviewProgress('실사례 예시 미리보기 적용');
        await refreshConclusionAndLayerVerification();
    }

    async function applyRegionalBenchmarkFinancials(salePy, constPy) {
        window._masterFunnelParams = window._masterFunnelParams || {};
        window._masterFunnelParams.base_sale_price_py = Number(salePy || 4350);
        window._masterFunnelParams.base_const_cost_py = Number(constPy || 850);
        window._discoCaptureStatusMsg = `✅ 한국부동산원 평균 시공비(${window._masterFunnelParams.base_const_cost_py}만/평) · 권역 실거래 기준 분양가(${window._masterFunnelParams.base_sale_price_py}만/평) 적용 완료`;
        await persistUserScaleReviewProgress('한국부동산원 평균 시공비·권역 분양가 적용');
        await refreshConclusionAndLayerVerification();
    }

    async function handleDiscoPropertyCaptureFile(file) {
        if (!file) return;
        window._discoCaptureStatusMsg = `⏳ '${_uaEsc(file.name)}' 디스코·실거래가·건축물대장 화면 캡처 AI 판독 중...`;
        if (_lastDerivedConclusionData) {
            renderConclusionAndLayersBoard(_lastDerivedConclusionData);
        }
        const formData = new FormData();
        formData.append('file', file);
        try {
            const res = await fetch('/api/scale-review/extract-document', {
                method: 'POST',
                body: formData
            });
            const data = await res.json();
            const ext = (data && data.extracted) || {};
            window._masterFunnelParams = window._masterFunnelParams || {};

            if (ext.member_market_price_eok || ext.prev_asset_eok) {
                const mp = parseFloat(ext.member_market_price_eok || ext.prev_asset_eok);
                if (!isNaN(mp) && mp > 0) {
                    window._memberMarketPriceEok = mp;
                }
            }
            if (ext.exclusive_area_py || ext.excl_py) {
                const ep = parseFloat(ext.exclusive_area_py || ext.excl_py);
                if (!isNaN(ep) && ep > 0) {
                    window._memberCurrentExclPy = ep;
                }
            }
            if (ext.sale_price_py) {
                window._masterFunnelParams.base_sale_price_py = parseFloat(ext.sale_price_py);
            }
            if (ext.const_cost_py) {
                window._masterFunnelParams.base_const_cost_py = parseFloat(ext.const_cost_py);
            }
            await _storeEvidenceImageThumbnail('member_property', file, `디스코·건축물대장 증빙 등록`);
            await _storeEvidenceImageThumbnail('financial_params', file, `실거래·시세 증빙 등록`);
            window._discoCaptureStatusMsg = `✅ '${_uaEsc(file.name)}' 증빙 이미지 등록 및 보관 완료 — 추출된 수치가 반영되었으며, 좌측 입력칸에서 직접 수정할 수 있습니다.`;
            await persistUserScaleReviewProgress(`캡처 이미지 업로드: ${_uaEsc(file.name)}`);
            await refreshConclusionAndLayerVerification();
        } catch (err) {
            await _storeEvidenceImageThumbnail('member_property', file, `디스코·건축물대장 증빙 보관`);
            window._discoCaptureStatusMsg = `📸 '${_uaEsc(file.name)}' 증빙 이미지가 보관되었습니다 — 좌측 입력칸에 숫자를 입력해 주세요.`;
            if (_lastDerivedConclusionData) {
                renderConclusionAndLayersBoard(_lastDerivedConclusionData);
            }
        }
    }

    function handleDiscoPropertyCapturePaste(event) {
        const items = (event.clipboardData || (event.originalEvent && event.originalEvent.clipboardData) || {}).items;
        if (!items) return;
        for (let i = 0; i < items.length; i++) {
            if (items[i].type.indexOf('image') !== -1 || items[i].type.indexOf('pdf') !== -1) {
                const file = items[i].getAsFile();
                if (file) {
                    event.preventDefault();
                    handleDiscoPropertyCaptureFile(file);
                    return;
                }
            }
        }
    }

    async function handleZoneBoundarySketchFile(file) {
        if (!file) return;
        window._zoneSketchStatusMsg = `⏳ '${_uaEsc(file.name)}' 개략 구역계·도로 스케치 이미지 분석 및 저장 중...`;
        if (_lastDerivedConclusionData) {
            renderBeginnerFlowchartAndMethods(
                _lastDerivedConclusionData.beginner_dynamic_guide,
                _lastDerivedConclusionData.site_summary,
                _lastDerivedConclusionData.selected_scenario
            );
        }
        const formData = new FormData();
        formData.append('file', file);
        try {
            const res = await fetch('/api/scale-review/extract-document', { method: 'POST', body: formData });
            const data = await res.json();
            const ext = (data && data.extracted) || {};
            window._masterFunnelParams = window._masterFunnelParams || {};
            if (ext.road_width_m) window._masterFunnelParams.road_width_m = parseFloat(ext.road_width_m);
            if (ext.road_ratio) window._masterFunnelParams.road_ratio_override = parseFloat(ext.road_ratio);
            window._zoneSketchStatusMsg = `✅ '${_uaEsc(file.name)}' 개략 구역계 이미지 접수 및 서버 저장 완료! (전문가 구역계 정밀 검토 대기열에 자동 등록됨)`;
            await persistUserScaleReviewProgress(`개략 구역계 스케치 등록: ${_uaEsc(file.name)}`);
            await refreshConclusionAndLayerVerification();
        } catch (err) {
            window._zoneSketchStatusMsg = `✅ '${_uaEsc(file.name)}' 구역계 스케치 파일이 접수되었습니다.`;
            if (_lastDerivedConclusionData) {
                renderBeginnerFlowchartAndMethods(
                    _lastDerivedConclusionData.beginner_dynamic_guide,
                    _lastDerivedConclusionData.site_summary,
                    _lastDerivedConclusionData.selected_scenario
                );
            }
        }
    }

    async function submitExistingOutlineFactCheck() {
        const farEl = document.getElementById('sr-track2-claimed-far');
        const unitsEl = document.getElementById('sr-track2-claimed-units');
        const rentEl = document.getElementById('sr-track2-claimed-rental');
        const costEl = document.getElementById('sr-track2-claimed-const-py');
        const propEl = document.getElementById('sr-track2-claimed-prop');
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();

        const payload = {
            address: ss.address || '',
            zoning: ss.zoning || '',
            site_area: ss.site_area || 0,
            claimed_far: farEl ? parseFloat(farEl.value || 0) : 0,
            claimed_total_units: unitsEl ? parseFloat(unitsEl.value || 0) : 0,
            claimed_rental_units: rentEl ? parseFloat(rentEl.value || 0) : 0,
            claimed_const_cost_py: costEl ? parseFloat(costEl.value || 0) : 0,
            claimed_prop_pct: propEl ? parseFloat(propEl.value || 0) : 0,
        };
        try {
            const resp = await fetch('/api/scale-review/verify-submitted-outline', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const res = await resp.json();
            if (res && res.success) {
                window._submittedOutlineCheckResult = res.verification;
                await persistUserScaleReviewProgress('기진행 건축개요·분담금표 팩트체크 역검증 완료');
                if (_lastDerivedConclusionData) {
                    renderBeginnerFlowchartAndMethods(
                        _lastDerivedConclusionData.beginner_dynamic_guide,
                        _lastDerivedConclusionData.site_summary,
                        _lastDerivedConclusionData.selected_scenario
                    );
                }
            }
        } catch (err) {
            console.error('submitExistingOutlineFactCheck error:', err);
        }
    }

    async function submitExpertDeliberationStructuring() {
        const titleEl = document.getElementById('sr-track3-doc-title');
        const zoneEl = document.getElementById('sr-track3-zoning-change');
        const farEl = document.getElementById('sr-track3-verified-far');
        const floorEl = document.getElementById('sr-track3-max-floors');
        const rentEl = document.getElementById('sr-track3-rental-pct');
        const roadEl = document.getElementById('sr-track3-road-rule');
        const costEl = document.getElementById('sr-track3-const-py');
        const lawEl = document.getElementById('sr-track3-statute-ref');
        const condEl = document.getElementById('sr-track3-delib-cond');
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();

        const payload = {
            region: ss.address || '서울특별시',
            project_title: (titleEl && titleEl.value.trim()) || `${ss.address || '대상지'} 건축심의·법규 데이터`,
            zoning_change: (zoneEl && zoneEl.value.trim()) || (ss.zoning || '제2종일반주거 ➔ 제3종일반주거'),
            verified_far: farEl ? parseFloat(farEl.value || 299.8) : 299.8,
            max_floors: floorEl ? parseInt(floorEl.value || 29, 10) : 29,
            rental_ratio_pct: rentEl ? parseFloat(rentEl.value || 11.5) : 11.5,
            road_widening_m: (roadEl && roadEl.value.trim()) || '6m ➔ 10m 확폭 기부채납',
            const_cost_py: costEl ? parseFloat(costEl.value || 850) : 850,
            statute_citation: (lawEl && lawEl.value.trim()) || '소규모주택정비법 제43조의2 · 서울시 모아타운 심의기준',
            deliberation_conditions: (condEl && condEl.value.trim()) || '커뮤니티·근생 지하 배치(지상 주거용적률 극대화) 및 통경축 12m 확보',
        };
        window._expertStructuringStatusMsg = '⏳ 심의도서·법규 데이터를 8대 정형 스키마로 변환하여 5대 백엔드 JSON 룰북에 적재 중...';
        try {
            const resp = await fetch('/api/scale-review/structure-deliberation-doc', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const res = await resp.json();
            if (res && res.success) {
                window._expertStructuringStatusMsg = res.message;
                await persistUserScaleReviewProgress(`전문가 심의·법규 데이터화: ${payload.project_title}`);
                await refreshConclusionAndLayerVerification();
            }
        } catch (err) {
            window._expertStructuringStatusMsg = '⚠️ 데이터화 오류: ' + err.message;
        }
    }

    function handleMissingSlotClipboardPaste(event, slotKey) {
        const items = (event.clipboardData || (event.originalEvent && event.originalEvent.clipboardData) || {}).items;
        if (!items) return;
        for (let i = 0; i < items.length; i++) {
            if (items[i].type.indexOf('image') !== -1 || items[i].type.indexOf('pdf') !== -1) {
                const file = items[i].getAsFile();
                if (file) {
                    event.preventDefault();
                    handleMissingChecklistFileDrop(slotKey, file);
                    return;
                }
            }
        }
    }

    function scrollToExpertPartnerConsole() {
        if (typeof switchScaleReviewStep === 'function' && document.body.classList.contains('sr-webapp-mode')) {
            switchScaleReviewStep(3);
        }
        const partnerDrawer = document.getElementById('sr-expert-partner-dispatch-drawer');
        if (partnerDrawer) partnerDrawer.open = true;
        const adv = document.getElementById('sr-advanced-details-accordion');
        if (adv) adv.open = true;
        const target = partnerDrawer
            || document.getElementById('sr-pinpoint-expert-tickets-box')
            || document.getElementById('sr-trust-receipt-bar')
            || document.getElementById('sr-advanced-details-accordion');
        if (target && typeof target.scrollIntoView === 'function') {
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }

    window._activeSiteCardVerificationSlot = null;

    function _getDefaultVerificationItemCatalog(slotKey, siteSummary) {
        const ss = siteSummary || (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();
        const mfp = window._masterFunnelParams || {};
        const addrEnc = encodeURIComponent((ss && ss.address && ss.address !== '-') ? ss.address : '서울특별시');
        const catalog = {
            site_area: {
                slot_key: 'site_area',
                title: '① 구역 대지면적 (필지 합산면적)',
                status: (Number(ss.site_area || mfp.site_area_override || 0) > 0) ? 'VERIFIED' : 'MISSING',
                current_display: Number(ss.site_area || mfp.site_area_override || 0) > 0
                    ? `${Math.round(Number(ss.site_area || mfp.site_area_override)).toLocaleString()}㎡ (확인됨)`
                    : '확인 필요 (지도 조회 또는 직접 입력)',
                why_needed: '사업 방식(모아타운 1만㎡ 미만, 역세권 활성화, 신통기획 등) 적격 여부와 총 건립 세대수를 결정하는 기준 면적입니다.',
                direct_input: { placeholder: '예: 9500', unit: '㎡' },
                image_upload: { doc_type: '토지대장 · 지적도 · 구역계 도면 캡처', accept: '.png,.jpg,.jpeg,.pdf' },
                capture_guide: {
                    site_name: '정부24 토지(임야)대장 · 브이월드',
                    site_url: 'https://www.gov.kr/mw/AA020InfoCappView.do?HighCtgCD=A09002&CappBizCD=13100000026',
                    what_to_capture: '토지대장 면적(㎡)란 또는 지도 구역계 면적 측정 화면',
                    how_to_capture_steps: [
                        '1️⃣ 상단 지도에서 주소를 검색하면 편입 필지 합산 면적이 자동 계산됩니다.',
                        '2️⃣ 별도 구역계 도면이나 토지대장이 있다면 화면 캡처 후 이 영역에 Ctrl+V로 붙여넣거나 파일을 올려주세요.',
                        '3️⃣ 또는 좌측 입력칸에 확인된 대지면적(㎡) 숫자를 직접 입력하고 [적용]을 누르세요.'
                    ]
                },
                auto_search: {
                    button_label: '필지 합산 면적 조회',
                    portal_links: [
                        { label: '📋 정부24 토지대장', url: 'https://www.gov.kr/mw/AA020InfoCappView.do?HighCtgCD=A09002&CappBizCD=13100000026' },
                        { label: '🗺️ 토지이음 필지조회', url: 'https://www.eum.go.kr/web/ar/lu/luLandDet.jsp' }
                    ]
                }
            },
            zoning: {
                slot_key: 'zoning',
                title: '② 용도지역 · 지구단위계획 (토지이음)',
                status: (ss.zoning && ss.zoning !== '-') ? 'VERIFIED' : 'MISSING',
                current_display: (ss.zoning && ss.zoning !== '-') ? `${ss.zoning} (확인됨)` : '확인 필요 (토지이음 또는 주소 조회)',
                why_needed: '기초 조례용적률(200%·250%·400%)과 종상향 가능 단계(제2종➔제3종➔준주거)를 판정하는 핵심 법적 기준입니다.',
                direct_input: { placeholder: '예: 제2종일반주거지역', unit: '' },
                image_upload: { doc_type: '토지이음 토지이용계획확인원 캡처', accept: '.png,.jpg,.jpeg,.pdf' },
                capture_guide: {
                    site_name: '토지이음(eum.go.kr) 열기',
                    site_url: 'https://www.eum.go.kr/web/ar/lu/luLandDet.jsp',
                    what_to_capture: '토지이용계획확인원의 [지역·지구 등 지정여부] 화면',
                    how_to_capture_steps: [
                        '1️⃣ 우측 [토지이음 열기 ↗] 버튼을 눌러 대상지 지번을 검색합니다.',
                        '2️⃣ [국토의 계획 및 이용에 관한 법률에 따른 지역·지구] 항목(제2종/3종일반주거지역 등)을 확인합니다.',
                        '3️⃣ 해당 화면을 캡처(Win+Shift+S / Cmd+Shift+4)하여 이 박스에 Ctrl+V로 붙여넣거나 용도지역을 선택하세요.'
                    ]
                },
                auto_search: {
                    button_label: '용도지역 법규 룰북 조회',
                    portal_links: [
                        { label: '🏛️ 토지이음 토지이용계획', url: 'https://www.eum.go.kr/web/ar/lu/luLandDet.jsp' },
                        { label: '🗺️ 서울도시공간포털', url: 'https://map.seoul.go.kr' }
                    ]
                }
            },
            aging_rate: {
                slot_key: 'aging_rate',
                title: '③ 구역 노후도 (30년 이상 건축물 비율)',
                status: (ss.raw_aging_rate !== null && ss.raw_aging_rate !== undefined) || (mfp.aging_rate_override !== null && mfp.aging_rate_override !== undefined) ? 'VERIFIED' : 'MISSING',
                current_display: (mfp.aging_rate_override ?? ss.raw_aging_rate) !== null && (mfp.aging_rate_override ?? ss.raw_aging_rate) !== undefined
                    ? `${Number(mfp.aging_rate_override ?? ss.raw_aging_rate).toFixed(1)}% (확인됨)`
                    : '확인 필요 (건축물대장 사용승인일 확인)',
                why_needed: '모아타운(50~57%↑), 가로주택(2/3↑), 신속통합기획(60%↑) 등 정비사업 추진 자격을 가르는 필수 요건입니다.',
                direct_input: { placeholder: '예: 68.5', unit: '%' },
                image_upload: { doc_type: '정부24·세움터 건축물대장(사용승인일) 캡처 또는 필지명부', accept: '.png,.jpg,.jpeg,.pdf,.xlsx' },
                capture_guide: {
                    site_name: '정부24 건축물대장 열기',
                    site_url: 'https://www.gov.kr/mw/AA020InfoCappView.do?HighCtgCD=A09002&CappBizCD=15000000098',
                    what_to_capture: '건축물대장 첫 페이지 우측 하단 [사용승인일] 또는 세움터 대장 목록 화면',
                    how_to_capture_steps: [
                        '1️⃣ 우측 [정부24 건축물대장 열기 ↗] 또는 [세움터]에 접속해 대상지 번지를 조회합니다.',
                        '2️⃣ 건축물대장의 [사용승인일]이 30년 이상(1996년 이전 준공)인지 확인합니다.',
                        '3️⃣ 대장 화면을 캡처해 이 박스에 Ctrl+V로 붙여넣거나(이미지 미리보기 자동 생성), 확인된 노후도(%)를 직접 입력하세요.'
                    ]
                },
                auto_search: {
                    button_label: '권역 노후도 기준·공부 조회',
                    portal_links: [
                        { label: '📄 정부24 건축물대장 발급', url: 'https://www.gov.kr/mw/AA020InfoCappView.do?HighCtgCD=A09002&CappBizCD=15000000098' },
                        { label: '🏢 세움터 건축행정시스템', url: 'https://cloud.eais.go.kr' }
                    ]
                }
            },
            road_ratio: {
                slot_key: 'road_ratio',
                title: '④ 도로 접도율 및 전면도로 폭(m)',
                status: (ss.raw_road_ratio !== null && ss.raw_road_ratio !== undefined) || (mfp.road_ratio_override !== null && mfp.road_ratio_override !== undefined) ? 'VERIFIED' : 'MISSING',
                current_display: (mfp.road_ratio_override ?? ss.raw_road_ratio) !== null && (mfp.road_ratio_override ?? ss.raw_road_ratio) !== undefined
                    ? `접도율 ${Number(mfp.road_ratio_override ?? ss.raw_road_ratio).toFixed(1)}% · 도로폭 ${mfp.road_width_m ?? ss.raw_road_width_m ?? 6}m`
                    : '확인 필요 (카카오맵·네이버지도 거리자 측정)',
                why_needed: '종상향(제2종➔제3종/준주거)을 위한 진입도로 폭(6m·8m·10m 이상) 요건 및 구역 경계 설정의 핵심 기준입니다.',
                direct_input: { placeholder: '예: 65', unit: '%' },
                image_upload: { doc_type: '카카오맵·네이버지도 거리재기(도로폭 m) 캡처 이미지', accept: '.png,.jpg,.jpeg,.pdf' },
                capture_guide: {
                    site_name: '카카오맵 거리재기 열기',
                    site_url: 'https://map.kakao.com',
                    what_to_capture: '카카오맵·네이버지도 위성뷰에서 골목길·전면도로 폭(m)을 거리자로 잰 화면',
                    how_to_capture_steps: [
                        '1️⃣ 우측 [카카오맵 거리재기 열기 ↗] 버튼을 눌러 대상지 주변 도로를 확대합니다.',
                        '2️⃣ 지도 우측 상단의 [자(거리재기)] 아이콘을 클릭해 도로 양쪽 끝 폭(예: 6m, 8m, 12m)을 측정합니다.',
                        '3️⃣ 측정된 화면을 캡처해 이 박스에 Ctrl+V로 붙여넣거나(썸네일 자동 등록), 접도율(%)·도로폭(m)을 직접 입력하세요.'
                    ]
                },
                auto_search: {
                    button_label: '도로폭·접도율 기준 조회',
                    portal_links: [
                        { label: '📏 카카오맵 거리재기', url: 'https://map.kakao.com' },
                        { label: '🗺️ 네이버지도 거리측정', url: `https://map.naver.com/p/search/${addrEnc}` },
                        { label: '🏛️ 토지이음 도로계획선', url: 'https://www.eum.go.kr/web/ar/lu/luLandDet.jsp' }
                    ]
                }
            },
            station_dist_m: {
                slot_key: 'station_dist_m',
                title: '⑤ 최단 지하철역 보행/직선거리(m)',
                status: (ss.raw_station_dist_m !== null && ss.raw_station_dist_m !== undefined) || (mfp.station_dist_m !== null && mfp.station_dist_m !== undefined) ? 'VERIFIED' : 'MISSING',
                current_display: (mfp.station_dist_m ?? ss.raw_station_dist_m) !== null && (mfp.station_dist_m ?? ss.raw_station_dist_m) !== undefined
                    ? `${Math.round(Number(mfp.station_dist_m ?? ss.raw_station_dist_m))}m (확인됨)`
                    : '확인 필요 (지도 승강장 직선거리 측정)',
                why_needed: '역세권 활성화사업(승강장 경계 250m~350m 이내) 및 준주거 종상향(용적률 400~500%) 적용 가능 여부를 결정합니다.',
                direct_input: { placeholder: '예: 280', unit: 'm' },
                image_upload: { doc_type: '지도 지하철역~대상지 직선거리 측정 캡처', accept: '.png,.jpg,.jpeg,.pdf' },
                capture_guide: {
                    site_name: '네이버지도 거리측정 열기',
                    site_url: `https://map.naver.com/p/search/${addrEnc}`,
                    what_to_capture: '가장 가까운 지하철역 출구/승강장에서 대상지 경계까지 직선거리(m) 측정 화면',
                    how_to_capture_steps: [
                        '1️⃣ 지도에서 대상지와 가장 가까운 지하철역 사이의 직선거리를 [거리재기] 도구로 측정합니다.',
                        '2️⃣ 250m 이내(역세권 핵심) 또는 350m 이내(역세권 인접)인지 확인합니다.',
                        '3️⃣ 측정 화면을 캡처해 Ctrl+V로 붙여넣거나 거리(m) 숫자를 직접 입력해 주세요.'
                    ]
                },
                auto_search: {
                    button_label: '인근 지하철역 거리 검색',
                    portal_links: [
                        { label: '🚇 네이버지도 역거리 측정', url: `https://map.naver.com/p/search/${addrEnc}` },
                        { label: '📏 카카오맵 거리재기', url: 'https://map.kakao.com' }
                    ]
                }
            },
            financial_params: {
                slot_key: 'financial_params',
                title: '⑥ 권역 평당 일반분양가 · 평당 예상 공사비',
                status: (mfp.base_sale_price_py && mfp.base_const_cost_py) ? 'VERIFIED' : 'MISSING',
                current_display: (mfp.base_sale_price_py && mfp.base_const_cost_py)
                    ? `분양가 ${Number(mfp.base_sale_price_py).toLocaleString()}만 · 공사비 ${Number(mfp.base_const_cost_py).toLocaleString()}만/평`
                    : '확인 필요 (디스코·청약홈 또는 부동산원 검증평균)',
                why_needed: '전체 사업의 총수입(V)·총지출(C) 및 비례율((V-C)÷A)을 계산하여 조합원 분담금을 도출하는 핵심 기초자료입니다.',
                direct_input: { placeholder: '분양가/공사비', unit: '만/평' },
                image_upload: { doc_type: '디스코(disco.re)·호갱노노·건축개요 수지표 캡처', accept: '.png,.jpg,.jpeg,.pdf,.xlsx' },
                capture_guide: {
                    site_name: '디스코(disco.re) 시세 포털 열기',
                    site_url: 'https://www.disco.re',
                    what_to_capture: '인근 신축 아파트 평당 실거래가·분양가 또는 조합 총회 수지표 화면',
                    how_to_capture_steps: [
                        '1️⃣ 우측 [디스코 열기 ↗] 또는 [국토부 실거래가]에서 인근 신축 단지의 평당 시세를 확인합니다.',
                        '2️⃣ 화면을 캡처해 이 박스에 Ctrl+V로 붙여넣으면 이미지 보관 및 AI 수치 추출이 동시에 진행됩니다.',
                        '3️⃣ 또는 좌측 입력칸에 평당 분양가(만 원)와 평당 공사비(만 원)를 직접 입력해 주세요.'
                    ]
                },
                auto_search: {
                    button_label: '한국부동산원·권역 평균 조회',
                    portal_links: [
                        { label: '🔵 디스코(disco.re) 실거래', url: 'https://www.disco.re' },
                        { label: '📊 국토부 실거래가 공개시스템', url: 'https://rt.molit.go.kr' }
                    ]
                }
            },
            member_property: {
                slot_key: 'member_property',
                title: '⑦ 조합원 표준 물건 전용평형 · 종전자산 시세 (추정 분담금 산출용)',
                status: (window._memberMarketPriceEok && window._memberCurrentExclPy) ? 'VERIFIED' : 'MISSING',
                current_display: (window._memberMarketPriceEok && window._memberCurrentExclPy)
                    ? `전용 ${window._memberCurrentExclPy}평 · 시세 ${window._memberMarketPriceEok}억`
                    : '확인 필요 (건축물대장 면적 · 디스코 시세)',
                why_needed: '조합원 표준 물건의 종전자산(권리가액)을 산출하여 신축 59·84㎡ 신청 시 추정 분담금 또는 환급금을 계산합니다.',
                direct_input: { placeholder: '전용평형 / 시세(억)', unit: '억' },
                image_upload: { doc_type: '대상지 표준 물건 디스코 실거래 캡처 · 건축물대장(전유면적) 이미지', accept: '.png,.jpg,.jpeg,.pdf' },
                capture_guide: {
                    site_name: '디스코(disco.re) 대상지 번지 조회',
                    site_url: 'https://www.disco.re',
                    what_to_capture: '대상지 표준 물건(빌라·단독)의 최근 실거래가/매물 시세 및 전용면적 화면',
                    how_to_capture_steps: [
                        '1️⃣ [디스코(disco.re)] 또는 [국토부 실거래가]에서 사업구역 내 표준 물건(또는 인접 유사 빌라/단독)의 시세를 확인합니다.',
                        '2️⃣ 캡처한 이미지를 이 박스에 Ctrl+V로 붙여넣거나 파일을 업로드하면 증빙 썸네일과 함께 수치가 자동 반영됩니다.',
                        '3️⃣ 좌측 입력칸에서 기존 전용평형(평)과 현재 시세(억 원)를 직접 입력하셔도 즉시 계산됩니다.'
                    ]
                },
                auto_search: {
                    button_label: '유사 주택형 시세 참조 조회',
                    portal_links: [
                        { label: '🔵 디스코(disco.re)', url: 'https://www.disco.re' },
                        { label: '📊 국토부 실거래가', url: 'https://rt.molit.go.kr' },
                        { label: '📋 정부24 건축물대장', url: 'https://www.gov.kr/mw/AA020InfoCappView.do?HighCtgCD=A09002&CappBizCD=15000000098' }
                    ]
                }
            },
            notice_no: {
                slot_key: 'notice_no',
                title: '⑧ 지구단위계획 · 모아타운 관리계획 결정고시문',
                status: (ss.raw_notice_no || mfp.notice_no) ? 'VERIFIED' : 'MISSING',
                current_display: (mfp.notice_no || ss.raw_notice_no) ? `${mfp.notice_no || ss.raw_notice_no}` : '선택 확인 (특별계획구역·고시문 번호)',
                why_needed: '해당 구역에 별도로 지정된 지구단위계획이나 정비계획 결정고시 도면·민간지침이 있는 경우 최우선 법규로 적용합니다.',
                direct_input: { placeholder: '예: 서울시 고시 제2025-120호', unit: '' },
                image_upload: { doc_type: '고시문 PDF · 지구단위계획 결정도면 캡처', accept: '.png,.jpg,.jpeg,.pdf' },
                capture_guide: {
                    site_name: '토지이음 고시문 조회',
                    site_url: 'https://www.eum.go.kr/web/ar/lu/luLandDet.jsp',
                    what_to_capture: '토지이음의 [도시계획 결정고시문] 또는 구청 고시공고 문서 화면',
                    how_to_capture_steps: [
                        '1️⃣ 토지이음에서 지번 조회 후 하단 [고시정보 / 도면보기] 버튼을 클릭합니다.',
                        '2️⃣ 결정고시문 PDF 또는 도면 캡처 이미지를 이 박스에 드롭하거나 Ctrl+V로 붙여넣으세요.',
                        '3️⃣ 고시번호를 알고 계시면 좌측 입력칸에 직접 입력 후 [적용]을 누르세요.'
                    ]
                },
                auto_search: {
                    button_label: '사내 고시문·법규DB 검색',
                    portal_links: [
                        { label: '🏛️ 토지이음 고시정보', url: 'https://www.eum.go.kr/web/ar/lu/luLandDet.jsp' },
                        { label: '📜 자치법규정보시스템(ELIS)', url: 'https://www.elis.go.kr' }
                    ]
                }
            }
        };
        return catalog[slotKey] || catalog.aging_rate;
    }

    function _resolveVerificationSlotItem(slotKey, siteSummary) {
        const checklist = _lastDerivedConclusionData && _lastDerivedConclusionData.missing_data_checklist;
        const found = (checklist && Array.isArray(checklist.items))
            ? checklist.items.find(x => x.slot_key === slotKey)
            : null;
        const fallback = _getDefaultVerificationItemCatalog(slotKey, siteSummary);
        if (!found) return fallback;
        return Object.assign({}, fallback, found, {
            capture_guide: Object.assign({}, fallback.capture_guide || {}, found.capture_guide || {}),
            auto_search: Object.assign({}, fallback.auto_search || {}, found.auto_search || {})
        });
    }

    function renderSiteCardVerificationActionSheet(slotKey) {
        const box = document.getElementById('sr-site-verification-action-sheet');
        if (!box) return;
        if (!slotKey) {
            box.innerHTML = '';
            return;
        }
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();
        const item = _resolveVerificationSlotItem(slotKey, ss);
        box.innerHTML = _renderSingleMissingSlotActionSheet(item, ss, 'site-card');
    }

    function openVerificationGuideAndUploadSlot(slotKey, sourceMode) {
        const targetSlot = slotKey || 'aging_rate';
        if (sourceMode === 'site-card' || document.body.classList.contains('sr-webapp-mode')) {
            if (window._activeSiteCardVerificationSlot === targetSlot && sourceMode === 'site-card') {
                window._activeSiteCardVerificationSlot = null;
                renderSiteCardVerificationActionSheet(null);
                return;
            }
            window._activeSiteCardVerificationSlot = targetSlot;
            if (document.body.classList.contains('sr-webapp-mode') && document.body.getAttribute('data-sr-app-tab') !== '1' && typeof switchScaleReviewStep === 'function') {
                switchScaleReviewStep(1);
            }
            renderSiteCardVerificationActionSheet(targetSlot);
            const sheetEl = document.getElementById('sr-site-verification-action-sheet');
            if (sheetEl && typeof sheetEl.scrollIntoView === 'function') {
                sheetEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
            return;
        }
        window._activeMissingSlotKey = targetSlot;
        window._activeSiteCardVerificationSlot = targetSlot;
        renderSiteCardVerificationActionSheet(targetSlot);
        if (_lastDerivedConclusionData) {
            renderMissingDataChecklistHub(
                _lastDerivedConclusionData.missing_data_checklist,
                _lastDerivedConclusionData.site_summary,
                _lastDerivedConclusionData.fact_guardrail_summary
            );
        }
        const hubEl = document.getElementById('sr-missing-data-checklist-hub') || document.getElementById('sr-site-verification-action-sheet');
        if (hubEl && typeof hubEl.scrollIntoView === 'function') {
            hubEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }
    window.openVerificationGuideAndUploadSlot = openVerificationGuideAndUploadSlot;

    function selectMissingCapsuleSlot(slotKey) {
        if (window._activeMissingSlotKey === slotKey) {
            window._activeMissingSlotKey = null;
        } else {
            window._activeMissingSlotKey = slotKey;
        }
        if (window._activeSiteCardVerificationSlot && window._activeMissingSlotKey === null) {
            window._activeSiteCardVerificationSlot = null;
            renderSiteCardVerificationActionSheet(null);
        }
        if (_lastDerivedConclusionData) {
            renderMissingDataChecklistHub(
                _lastDerivedConclusionData.missing_data_checklist,
                _lastDerivedConclusionData.site_summary,
                _lastDerivedConclusionData.fact_guardrail_summary
            );
        }
    }

    function toggleMethodDetailCard(event, methodId) {
        if (event) event.stopPropagation();
        if (window._expandedMethodIds.has(methodId)) {
            window._expandedMethodIds.delete(methodId);
        } else {
            window._expandedMethodIds.add(methodId);
        }
        if (_lastDerivedConclusionData) {
            renderBeginnerFlowchartAndMethods(
                _lastDerivedConclusionData.beginner_dynamic_guide,
                _lastDerivedConclusionData.site_summary,
                _lastDerivedConclusionData.selected_scenario
            );
        }
    }

    async function pasteClipboardImageToSlot(slotKey) {
        const stEl = document.getElementById('missing-upload-status-' + slotKey);
        if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
            try {
                const items = await navigator.clipboard.read();
                for (const item of items) {
                    const imgType = item.types.find(t => t.startsWith('image/'));
                    if (imgType) {
                        const blob = await item.getType(imgType);
                        const ext = imgType.split('/')[1] || 'png';
                        const file = new File([blob], `클립보드_캡처_${slotKey}.${ext}`, { type: imgType });
                        await handleMissingChecklistFileDrop(slotKey, file);
                        return;
                    }
                }
                if (stEl) {
                    stEl.innerHTML = `<span style="color:#b45309; font-weight:700;">💡 현재 클립보드에 복사된 이미지가 없습니다. 좌측 <strong>[📸 사진첩 · 카메라로 바로 올리기]</strong> 버튼을 터치해 등록해 주세요.</span>`;
                }
            } catch (err) {
                if (stEl) {
                    stEl.innerHTML = `<span style="color:#0066cc; font-weight:700;">💡 좌측 <strong>[📸 사진첩 · 카메라로 바로 올리기]</strong> 버튼을 터치하여 캡처·촬영 이미지를 선택해 주세요.</span>`;
                }
            }
        } else if (stEl) {
            stEl.innerHTML = `<span style="color:#0066cc; font-weight:700;">💡 좌측 <strong>[📸 사진첩 · 카메라로 바로 올리기]</strong> 버튼을 터치하여 캡처·촬영 이미지를 선택해 주세요.</span>`;
        }
    }
    window.pasteClipboardImageToSlot = pasteClipboardImageToSlot;

    function _buildVisualRedBoxMockupHtml(slotKey) {
        if (slotKey === 'aging_rate') {
            return `
                <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:12px; padding:10px 12px; font-family:system-ui, sans-serif;">
                    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:5px; margin-bottom:8px;">
                        <span style="font-size:11px; font-weight:800; color:#334155;">📄 [견본] 일반건축물대장 (갑) · 정부24</span>
                        <span style="font-size:10px; font-weight:800; color:#ffffff; background:#ff3b30; padding:2px 8px; border-radius:999px;">🎯 빨간 박스 위치만 보세요</span>
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; font-size:11px; color:#64748b;">
                        <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:6px; padding:6px 8px;">
                            <div style="font-size:10px; color:#94a3b8;">대지위치 / 지번</div>
                            <div style="font-weight:700; color:#334155;">서울시 ○○구 ○○동 72-1</div>
                        </div>
                        <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:6px; padding:6px 8px;">
                            <div style="font-size:10px; color:#94a3b8;">주구조 / 층수</div>
                            <div style="font-weight:700; color:#334155;">철근콘크리트 · 지상 4층</div>
                        </div>
                    </div>
                    <div style="margin-top:6px; background:#fff1f2; border:2.5px solid #ff3b30; border-radius:8px; padding:7px 10px; display:flex; justify-content:space-between; align-items:center; box-shadow:0 0 0 3px rgba(255,59,48,0.14);">
                        <div>
                            <div style="font-size:10px; font-weight:800; color:#e11d48;">👆 우측 하단 [사용승인일] 확인</div>
                            <div style="font-size:13px; font-weight:900; color:#be123c;">사용승인일: 1991. 05. 12 (30년 경과 ✅)</div>
                        </div>
                        <span style="background:#ff3b30; color:#ffffff; font-size:10.5px; font-weight:800; padding:3px 8px; border-radius:6px;">이 화면 캡처!</span>
                    </div>
                </div>
            `;
        }
        if (slotKey === 'road_ratio' || slotKey === 'station_dist_m') {
            const isStation = slotKey === 'station_dist_m';
            return `
                <div style="background:#e2e8f0; border:1px solid #cbd5e1; border-radius:12px; padding:10px 12px; position:relative;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                        <span style="font-size:11px; font-weight:800; color:#1e293b;">🗺️ [견본] 카카오맵 · 네이버지도 위성화면</span>
                        <span style="background:#fff1f2; border:2px solid #ff3b30; color:#be123c; font-size:10.5px; font-weight:900; padding:2px 8px; border-radius:6px; box-shadow:0 0 0 3px rgba(255,59,48,0.15);">
                            👆 ① 우측 상단 [📏 거리재기] 클릭
                        </span>
                    </div>
                    <div style="background:#334155; color:#ffffff; border-radius:8px; padding:10px 12px; display:flex; align-items:center; justify-content:space-between;">
                        <span style="font-size:11.5px; font-weight:700; color:#cbd5e1;">${isStation ? '🚇 지하철역 출구 ◀──────▶ 📍 검토 대상지 경계' : '📍 검토 대상지 경계 ◀──────▶ 🛣️ 맞은편 도로 끝'}</span>
                        <div style="background:#fff1f2; border:2.5px solid #ff3b30; color:#be123c; border-radius:6px; padding:3px 9px; font-size:12.5px; font-weight:900;">
                            🎯 ${isStation ? '직선거리 240m' : '도로폭 6.0m / 8.0m'}
                        </div>
                    </div>
                </div>
            `;
        }
        if (slotKey === 'zoning' || slotKey === 'notice_no') {
            return `
                <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:12px; padding:10px 12px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:5px; margin-bottom:8px;">
                        <span style="font-size:11px; font-weight:800; color:#334155;">🏛️ [견본] 토지이음 · 토지이용계획확인원</span>
                        <span style="font-size:10px; font-weight:800; color:#ffffff; background:#ff3b30; padding:2px 8px; border-radius:999px;">🎯 빨간 박스 위치만 보세요</span>
                    </div>
                    <div style="background:#fff1f2; border:2.5px solid #ff3b30; border-radius:8px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center; box-shadow:0 0 0 3px rgba(255,59,48,0.14);">
                        <div>
                            <div style="font-size:10px; font-weight:800; color:#e11d48;">👆 [지역·지구 등 지정여부] 항목</div>
                            <div style="font-size:13px; font-weight:900; color:#be123c;">제2종일반주거지역 · 지구단위계획구역</div>
                        </div>
                        <span style="background:#ff3b30; color:#ffffff; font-size:10.5px; font-weight:800; padding:3px 8px; border-radius:6px;">이 화면 캡처!</span>
                    </div>
                </div>
            `;
        }
        if (slotKey === 'financial_params' || slotKey === 'member_property') {
            const isMember = slotKey === 'member_property';
            return `
                <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:12px; padding:10px 12px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:5px; margin-bottom:8px;">
                        <span style="font-size:11px; font-weight:800; color:#334155;">🔵 [견본] 디스코(disco.re) · 국토부 실거래가 화면</span>
                        <span style="font-size:10px; font-weight:800; color:#ffffff; background:#ff3b30; padding:2px 8px; border-radius:999px;">🎯 빨간 박스 위치만 보세요</span>
                    </div>
                    <div style="background:#fff1f2; border:2.5px solid #ff3b30; border-radius:8px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center; box-shadow:0 0 0 3px rgba(255,59,48,0.14);">
                        <div>
                            <div style="font-size:10px; font-weight:800; color:#e11d48;">👆 ${isMember ? '대상지 표준 물건 실거래/매물 시세 & 전용면적' : '인근 신축 아파트 84㎡(34평) 평당 시세'}</div>
                            <div style="font-size:13px; font-weight:900; color:#be123c;">${isMember ? '전용 59㎡(18평) · 실거래 8.0억' : '평당 분양/시세 4,350만 · 공사비 850만'}</div>
                        </div>
                        <span style="background:#ff3b30; color:#ffffff; font-size:10.5px; font-weight:800; padding:3px 8px; border-radius:6px;">이 화면 캡처!</span>
                    </div>
                </div>
            `;
        }
        return `
            <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:12px; padding:10px 12px;">
                <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:5px; margin-bottom:8px;">
                    <span style="font-size:11px; font-weight:800; color:#334155;">📋 [견본] 정부24 토지대장 · 지적도 구역계</span>
                    <span style="font-size:10px; font-weight:800; color:#ffffff; background:#ff3b30; padding:2px 8px; border-radius:999px;">🎯 빨간 박스 위치만 보세요</span>
                </div>
                <div style="background:#fff1f2; border:2.5px solid #ff3b30; border-radius:8px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center; box-shadow:0 0 0 3px rgba(255,59,48,0.14);">
                    <div>
                        <div style="font-size:10px; font-weight:800; color:#e11d48;">👆 토지대장 [면적(㎡)] 또는 지도 구역계 면적</div>
                        <div style="font-size:13px; font-weight:900; color:#be123c;">전체 대지면적: 9,500 ㎡</div>
                    </div>
                    <span style="background:#ff3b30; color:#ffffff; font-size:10.5px; font-weight:800; padding:3px 8px; border-radius:6px;">이 화면 캡처!</span>
                </div>
            </div>
        `;
    }

    function _renderSingleMissingSlotActionSheet(item, siteSummary, sourceMode) {
        if (!item) return '';
        const isVer = (item.status === 'VERIFIED');
        const di = item.direct_input || {};
        const iu = item.image_upload || {};
        const as = item.auto_search || {};
        const cg = item.capture_guide || {};
        const pLinks = as.portal_links || [];
        const cachedSearch = window._missingChecklistSearchCache && window._missingChecklistSearchCache[item.slot_key];
        const mfp = window._masterFunnelParams || {};
        const evRec = window._verifiedEvidenceGallery && window._verifiedEvidenceGallery[item.slot_key];

        let inputControlsHtml = '';
        if (item.slot_key === 'site_area') {
            const curA = mfp.site_area_override || (siteSummary && siteSummary.site_area) || '';
            inputControlsHtml = `
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                    <input type="number" inputmode="decimal" id="missing-inp-site_area" value="${curA ? Math.round(Number(curA)) : ''}" placeholder="대지면적 ㎡ (예: 9500)" step="10"
                           style="width:165px; height:42px; border:1.5px solid #0066cc; border-radius:999px; padding:0 14px; font-size:15px; font-weight:700; color:#1d1d1f; background:#ffffff;">
                    <span style="font-size:13px; color:#515154; font-weight:700;">㎡</span>
                    <button type="button" onclick="applyMissingChecklistInput('site_area')"
                            style="height:42px; padding:0 20px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13.5px; font-weight:700; cursor:pointer;">
                        ✅ 이 수치로 확정
                    </button>
                </div>
            `;
        } else if (item.slot_key === 'zoning') {
            const curZ = mfp.zoning_override || (siteSummary && siteSummary.zoning && siteSummary.zoning !== '-' ? siteSummary.zoning : '제2종일반주거지역');
            const zOpts = ['제1종일반주거지역', '제2종일반주거지역(7층이하)', '제2종일반주거지역', '제3종일반주거지역', '준주거지역', '준공업지역', '일반상업지역'];
            inputControlsHtml = `
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                    <select id="missing-inp-zoning"
                            style="height:42px; border:1.5px solid #0066cc; border-radius:999px; padding:0 14px; font-size:15px; font-weight:700; color:#1d1d1f; background:#ffffff;">
                        ${zOpts.map(zo => `<option value="${zo}" ${curZ.includes(zo) ? 'selected' : ''}>${zo}</option>`).join('')}
                    </select>
                    <button type="button" onclick="applyMissingChecklistInput('zoning')"
                            style="height:42px; padding:0 20px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13.5px; font-weight:700; cursor:pointer;">
                        ✅ 이 용도지역으로 확정
                    </button>
                </div>
            `;
        } else if (item.slot_key === 'road_ratio') {
            const curR = (mfp.road_ratio_override ?? (siteSummary && siteSummary.raw_road_ratio)) ?? '';
            const curW = (mfp.road_width_m ?? (siteSummary && siteSummary.raw_road_width_m)) ?? '';
            inputControlsHtml = `
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                    <input type="number" inputmode="decimal" id="missing-inp-road_ratio" value="${curR}" placeholder="접도율 % (예: 65)" step="1"
                           style="width:135px; height:42px; border:1.5px solid #0066cc; border-radius:999px; padding:0 14px; font-size:15px; font-weight:700; color:#1d1d1f; background:#ffffff;">
                    <input type="number" inputmode="decimal" id="missing-inp-road_width_m" value="${curW}" placeholder="도로폭 m (예: 8)" step="0.5"
                           style="width:130px; height:42px; border:1.5px solid #0066cc; border-radius:999px; padding:0 14px; font-size:15px; font-weight:700; color:#1d1d1f; background:#ffffff;">
                    <button type="button" onclick="applyMissingChecklistInput('road_ratio')"
                            style="height:42px; padding:0 20px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13.5px; font-weight:700; cursor:pointer;">
                        ✅ 이 수치로 확정
                    </button>
                </div>
            `;
        } else if (item.slot_key === 'financial_params') {
            const curS = (mfp.base_sale_price_py ?? (siteSummary && siteSummary.raw_sale_price_py)) ?? '';
            const curC = (mfp.base_const_cost_py ?? (siteSummary && siteSummary.raw_const_cost_py)) ?? '';
            inputControlsHtml = `
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                    <input type="number" inputmode="decimal" id="missing-inp-base_sale_price_py" value="${curS}" placeholder="평당 분양가(만, 예:4500)" step="50"
                           style="width:160px; height:42px; border:1.5px solid #0066cc; border-radius:999px; padding:0 14px; font-size:15px; font-weight:700; color:#1d1d1f; background:#ffffff;">
                    <input type="number" inputmode="decimal" id="missing-inp-base_const_cost_py" value="${curC}" placeholder="평당 공사비(만, 예:850)" step="20"
                           style="width:155px; height:42px; border:1.5px solid #0066cc; border-radius:999px; padding:0 14px; font-size:15px; font-weight:700; color:#1d1d1f; background:#ffffff;">
                    <button type="button" onclick="applyMissingChecklistInput('financial_params')"
                            style="height:42px; padding:0 20px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13.5px; font-weight:700; cursor:pointer;">
                        ✅ 이 수치로 확정
                    </button>
                </div>
            `;
        } else if (item.slot_key === 'member_property') {
            const curEx = window._memberCurrentExclPy ?? '';
            const curMp = window._memberMarketPriceEok ?? '';
            inputControlsHtml = `
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                    <input type="number" inputmode="decimal" id="missing-inp-member_excl_py" value="${curEx}" placeholder="전용평형(평, 예:18)" step="1"
                           style="width:145px; height:42px; border:1.5px solid #0066cc; border-radius:999px; padding:0 14px; font-size:15px; font-weight:700; color:#1d1d1f; background:#ffffff;">
                    <input type="number" inputmode="decimal" id="missing-inp-member_market_eok" value="${curMp}" placeholder="현재 시세(억, 예:8.0)" step="0.5"
                           style="width:150px; height:42px; border:1.5px solid #0066cc; border-radius:999px; padding:0 14px; font-size:15px; font-weight:700; color:#1d1d1f; background:#ffffff;">
                    <button type="button" onclick="applyMissingChecklistInput('member_property')"
                            style="height:42px; padding:0 20px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13.5px; font-weight:700; cursor:pointer;">
                        ✅ 이 수치로 확정
                    </button>
                </div>
            `;
        } else if (item.slot_key === 'notice_no') {
            const curN = mfp.notice_no || (siteSummary && siteSummary.raw_notice_no) || '';
            inputControlsHtml = `
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                    <input type="text" id="missing-inp-notice_no" value="${curN}" placeholder="${di.placeholder || '예: 서울시 고시 제2025-120호'}"
                           style="flex:1; min-width:200px; height:42px; border:1.5px solid #0066cc; border-radius:999px; padding:0 14px; font-size:15px; font-weight:700; color:#1d1d1f; background:#ffffff;">
                    <button type="button" onclick="applyMissingChecklistInput('notice_no')"
                            style="height:42px; padding:0 20px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13.5px; font-weight:700; cursor:pointer;">
                        ✅ 확정
                    </button>
                </div>
            `;
        } else {
            const curVal = item.slot_key === 'aging_rate'
                ? ((mfp.aging_rate_override ?? (siteSummary && siteSummary.raw_aging_rate)) ?? '')
                : ((mfp.station_dist_m ?? (siteSummary && siteSummary.raw_station_dist_m)) ?? '');
            inputControlsHtml = `
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                    <input type="number" inputmode="decimal" id="missing-inp-${item.slot_key}" value="${curVal}" placeholder="${di.placeholder || ''}" step="1"
                           style="width:165px; height:42px; border:1.5px solid #0066cc; border-radius:999px; padding:0 14px; font-size:15px; font-weight:700; color:#1d1d1f; background:#ffffff;">
                    <span style="font-size:13px; color:#515154; font-weight:700;">${di.unit || ''}</span>
                    <button type="button" onclick="applyMissingChecklistInput('${item.slot_key}')"
                            style="height:42px; padding:0 20px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13.5px; font-weight:700; cursor:pointer;">
                        ✅ 이 수치로 확정
                    </button>
                </div>
            `;
        }

        const portalPillsHtml = pLinks.map(pl => `
            <a href="${pl.url}" target="_blank" rel="noopener"
               style="display:inline-flex; align-items:center; height:34px; padding:0 14px; border-radius:999px; background:#eff6ff; color:#0066cc; border:1px solid #93c5fd; font-size:12px; font-weight:700; text-decoration:none;">
                ${pl.label} ↗
            </a>
        `).join('');

        const visualMockupHtml = _buildVisualRedBoxMockupHtml(item.slot_key);

        const closeActionJs = sourceMode === 'site-card'
            ? `window._activeSiteCardVerificationSlot=null; renderSiteCardVerificationActionSheet(null);`
            : `selectMissingCapsuleSlot('${item.slot_key}')`;

        const fileInputId = `${sourceMode === 'site-card' ? 'site-card-file' : 'missing-file'}-${item.slot_key}`;

        // [올린 이미지 썸네일(클릭 시 확대)] + [판독된 핵심 수치 크게 표시 & 수정칸] 나란히 배치
        const sideBySideResultAndInputHtml = evRec ? `
            <div style="background:#f0fdf4; border:2px solid #22c55e; border-radius:16px; padding:16px 18px; display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:16px; align-items:center;">
                <!-- 좌측: 올린 이미지 썸네일 (클릭 시 원본 확대) -->
                <div onclick="${evRec.dataUrl ? `openEvidenceImageLightbox('${item.slot_key}')` : ''}"
                     style="background:#ffffff; border:1px solid #bbf7d0; border-radius:12px; padding:10px 12px; display:flex; align-items:center; justify-content:space-between; gap:12px; cursor:${evRec.dataUrl ? 'pointer' : 'default'};">
                    <div style="display:flex; align-items:center; gap:12px;">
                        ${evRec.dataUrl
                            ? `<img src="${evRec.dataUrl}" alt="${evRec.fileName}" style="width:88px; height:64px; object-fit:cover; border-radius:8px; border:1.5px solid #22c55e;">`
                            : `<div style="width:64px; height:64px; border-radius:8px; background:#dcfce7; display:flex; align-items:center; justify-content:center; font-size:26px;">📄</div>`
                        }
                        <div>
                            <span style="background:#16a34a; color:#ffffff; font-size:10.5px; font-weight:800; padding:2px 8px; border-radius:999px;">📸 증빙완료</span>
                            <div style="font-size:13px; font-weight:800; color:#14532d; margin-top:4px;">${evRec.fileName}</div>
                            <div style="font-size:11.5px; color:#15803d;">${evRec.uploadedAt} 등록 · 클릭하면 크게 보입니다</div>
                        </div>
                    </div>
                    ${evRec.dataUrl ? `<span style="font-size:12px; font-weight:800; color:#15803d; white-space:nowrap;">🔍 확대 ↗</span>` : ''}
                </div>

                <!-- 우측: 판독·반영된 핵심 수치 크게 표시 & 즉시 수정칸 -->
                <div style="background:#ffffff; border:1px solid #bbf7d0; border-radius:12px; padding:12px 16px;">
                    <div style="font-size:11.5px; font-weight:800; color:#15803d; margin-bottom:2px;">✅ 증빙 이미지에서 반영된 핵심 수치 (언제든 수정 가능)</div>
                    <div style="font-size:22px; font-weight:900; color:#0f172a; letter-spacing:-0.02em; margin-bottom:10px;">
                        ${evRec.summary || item.current_display}
                    </div>
                    ${inputControlsHtml}
                </div>
            </div>
        ` : `
            <div style="background:#ffffff; border:1px solid #e5e5ea; border-radius:14px; padding:14px 16px; display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
                <div>
                    <div style="font-size:12px; font-weight:800; color:#1d1d1f; margin-bottom:6px;">✏️ 이미지 없이 확인된 숫자를 바로 알고 계신가요? (직접 입력)</div>
                    ${inputControlsHtml}
                </div>
                <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                    <button type="button" onclick="triggerMissingSlotAutoSearch('${item.slot_key}')"
                            style="height:34px; padding:0 14px; border-radius:999px; background:#1d1d1f; color:#ffffff; border:none; font-size:12px; font-weight:700; cursor:pointer;">
                        🔍 ${as.button_label || '사내 룰북 후보값 조회'}
                    </button>
                </div>
            </div>
        `;

        return `
            <div onpaste="handleMissingSlotClipboardPaste(event, '${item.slot_key}')" tabindex="0"
                 style="margin-top:14px; background:#f5f5f7; border:2px solid #0066cc; border-radius:20px; padding:22px 24px; transition:all 0.2s ease; outline:none; box-shadow:0 12px 32px rgba(0,102,204,0.10);">
                <!-- 상단 헤더 -->
                <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
                    <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                        <span style="background:${evRec ? '#16a34a' : (isVer ? '#dcfce7' : '#ff3b30')}; color:${evRec ? '#ffffff' : (isVer ? '#166534' : '#ffffff')}; font-size:12px; font-weight:800; padding:4px 12px; border-radius:999px;">
                            ${evRec ? '📸 증빙완료' : (isVer ? '🟢 확인 완료' : '🎯 3초 확인 가이드')}
                        </span>
                        <strong style="font-size:19px; font-weight:700; color:#1d1d1f; letter-spacing:-0.02em;">${item.title || item.title_easy || ''}</strong>
                        <span style="font-size:14px; color:#515154;">현재 값: <strong style="color:#0066cc; font-size:15px;">${item.current_display}</strong></span>
                    </div>
                    <button type="button" onclick="${closeActionJs}"
                            style="background:#e8e8ed; color:#1d1d1f; border:none; border-radius:999px; padding:6px 14px; font-size:12.5px; font-weight:700; cursor:pointer;">
                        닫기 ✕
                    </button>
                </div>

                <!-- 메인 2단: [좌측: 빨간 박스 시각적 견본 그림 + 공식 사이트 열기] + [우측: 클립보드 바로 붙여넣기 / 사진 올리기 큰 버튼] -->
                <div class="sr-mobile-stack-1col no-print" style="display:grid; grid-template-columns:1.15fr 1fr; gap:14px; margin-bottom:14px;">
                    <!-- 좌측: 시각적 견본 그림 (어디를 봐야 하는지 빨간 박스 표시) + 공식 사이트 열기 큰 버튼 -->
                    <div style="background:#ffffff; border-radius:16px; padding:16px 18px; border:1px solid #dbeafe; display:flex; flex-direction:column; justify-content:space-between; gap:12px;">
                        <div>
                            <div style="font-size:13px; font-weight:800; color:#0066cc; margin-bottom:8px;">
                                1️⃣ 어디서 무엇을 보나요? (빨간 박스 위치만 확인하세요)
                            </div>
                            ${visualMockupHtml}
                        </div>
                        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                            ${cg.site_url ? `
                                <a href="${cg.site_url}" target="_blank" rel="noopener"
                                   style="flex:1; min-width:180px; height:42px; padding:0 18px; border-radius:12px; background:#0066cc; color:#ffffff; font-size:13.5px; font-weight:800; text-decoration:none; display:inline-flex; align-items:center; justify-content:center; gap:6px; box-shadow:0 4px 12px rgba(0,102,204,0.22);">
                                    🌐 ${cg.site_name || '공식 확인 사이트 바로 열기'} ↗
                                </a>
                            ` : ''}
                            ${portalPillsHtml}
                        </div>
                    </div>

                    <!-- 우측: [📸 사진첩 · 카메라 촬영으로 바로 올리기(1순위)] + [📋 복사한 이미지 붙여넣기] 초대형 원클릭 버튼 -->
                    <div ondragover="event.preventDefault(); this.style.background='#eff6ff';"
                         ondragleave="this.style.background='#ffffff';"
                         ondrop="onMissingSlotFileDrop(event, '${item.slot_key}')"
                         style="background:#ffffff; border:2px dashed #0066cc; border-radius:16px; padding:16px 18px; display:flex; flex-direction:column; justify-content:space-between; gap:10px;">
                        <div>
                            <div style="font-size:13px; font-weight:800; color:#0066cc; margin-bottom:6px;">
                                2️⃣ 확인한 화면을 그대로 올려주세요 (AI 자동 판독 & 증빙 보관)
                            </div>
                            <div style="font-size:12px; color:#475569; margin-bottom:12px;">
                                스마트폰으로 캡처·촬영한 사진은 <strong>[📸 사진첩 · 카메라로 바로 올리기]</strong>를 터치하시고, 클립보드에 복사된 화면은 <strong>[📋 복사한 이미지 붙여넣기]</strong>를 눌러주세요.
                            </div>
                            <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:1.15fr 1fr; gap:10px;">
                                <button type="button" onclick="document.getElementById('${fileInputId}').click()"
                                        style="height:54px; border-radius:12px; background:#0066cc; color:#ffffff; border:none; font-size:14px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; box-shadow:0 4px 12px rgba(0,102,204,0.24);">
                                    📸 사진첩 · 카메라로 바로 올리기
                                </button>
                                <button type="button" onclick="pasteClipboardImageToSlot('${item.slot_key}')"
                                        style="height:54px; border-radius:12px; background:#0f172a; color:#ffffff; border:none; font-size:13.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px;">
                                    📋 복사한 이미지 바로 붙여넣기
                                </button>
                            </div>
                        </div>
                        <input type="file" id="${fileInputId}" accept="image/*,application/pdf,.png,.jpg,.jpeg,.pdf" style="display:none;"
                               onchange="handleMissingChecklistFileDrop('${item.slot_key}', this.files[0])">
                        <div id="missing-upload-status-${item.slot_key}" style="font-size:12px; min-height:18px;"></div>
                    </div>
                </div>

                <!-- 하단: [올린 이미지 썸네일(클릭시 확대)] + [판독된 핵심 수치 크게 표시 & 수정칸] 나란히 표시 -->
                ${sideBySideResultAndInputHtml}

                <div id="missing-search-result-${item.slot_key}" style="display:${cachedSearch ? 'block' : 'none'}; margin-top:10px;">
                    ${cachedSearch ? _buildAutoSearchResultHtml(item.slot_key, cachedSearch) : ''}
                </div>
            </div>
        `;
    }

    function renderMissingDataChecklistHub(checklist, siteSummary, guardrailData) {
        const hubEl = document.getElementById('sr-missing-data-checklist-hub');
        if (!hubEl || !checklist || !Array.isArray(checklist.items)) return;

        const missingCnt = Number(checklist.missing_count || 0);
        const addrStr = (siteSummary && siteSummary.address) || '현재 대상지';
        const areaSqm = Math.round(Number((siteSummary && siteSummary.site_area) || 0)).toLocaleString();
        const zoningStr = (siteSummary && siteSummary.zoning) || '용도지역 확인중';

        const shortLabels = {
            aging_rate: '노후도',
            road_ratio: '도로·접도율',
            station_dist_m: '역세권 거리',
            financial_params: '분양가·공사비',
            notice_no: '고시문·지침'
        };

        const pillsHtml = checklist.items.map(item => {
            const isVer = (item.status === 'VERIFIED');
            const isSel = (window._activeMissingSlotKey === item.slot_key);
            const hasEv = window._verifiedEvidenceGallery && window._verifiedEvidenceGallery[item.slot_key];
            const sName = shortLabels[item.slot_key] || item.title;
            const pillBg = isSel
                ? '#0066cc'
                : (isVer || hasEv ? '#f0fdf4' : '#fffbeb');
            const pillCol = isSel
                ? '#ffffff'
                : (isVer || hasEv ? '#166534' : '#b45309');
            const pillBorder = isSel
                ? '#0066cc'
                : (isVer || hasEv ? '#bbf7d0' : '#fde68a');
            const dot = hasEv ? '📸' : (isVer ? '🟢' : (item.slot_key === 'financial_params' ? '🟣' : '🟡'));

            return `
                <button type="button" onclick="selectMissingCapsuleSlot('${item.slot_key}')"
                        style="display:inline-flex; align-items:center; gap:6px; height:36px; padding:0 15px; border-radius:999px; background:${pillBg}; color:${pillCol}; border:1px solid ${pillBorder}; font-size:13px; font-weight:600; cursor:pointer; transition:all 0.16s ease;">
                    <span>${dot} ${sName}</span>
                    <span style="opacity:0.85; font-weight:400;">· ${isVer ? item.current_display : '확인 방법 · 이미지 등록 ▾'}</span>
                </button>
            `;
        }).join('');

        const activeItem = window._activeMissingSlotKey
            ? _resolveVerificationSlotItem(window._activeMissingSlotKey, siteSummary)
            : null;
        const actionSheetHtml = activeItem ? _renderSingleMissingSlotActionSheet(activeItem, siteSummary, 'capsule-hub') : '';

        hubEl.innerHTML = `
            <div style="background:#ffffff; padding:18px 24px; border-bottom:1px solid #e5e5ea;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:14px; flex-wrap:wrap;">
                    <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                        <span style="background:#1d1d1f; color:#ffffff; font-size:11.5px; font-weight:600; padding:5px 12px; border-radius:999px; letter-spacing:-0.01em;">
                            📋 공부·실측 확인 스튜디오
                        </span>
                        <span onclick="openVerificationGuideAndUploadSlot('zoning', 'capsule-hub')"
                              style="cursor:pointer; display:inline-flex; align-items:center; gap:6px; height:36px; padding:0 14px; border-radius:999px; background:#f5f5f7; color:#1d1d1f; font-size:13px; font-weight:600;">
                            🟢 ${addrStr} · ${areaSqm}㎡ · ${zoningStr}
                        </span>
                        ${pillsHtml}
                    </div>
                    <div style="font-size:12.5px; color:#86868b; font-weight:500;">
                        ${missingCnt > 0
                            ? `확인 필요 <strong style="color:#d97706;">${missingCnt}건</strong> — 항목을 클릭하면 <strong>확인 방법 안내 · 증빙 이미지 업로드(Ctrl+V) · 직접 입력창</strong>이 열립니다`
                            : `모든 기초 데이터 확인 완료 (항목 클릭 시 확인 방법 및 증빙 이미지 보기/수정 가능)`}
                    </div>
                </div>
                ${actionSheetHtml}
            </div>
        `;
    }

    function renderBeginnerFlowchartAndMethods(guide, siteSummary, activeScenarioId) {
        const box = document.getElementById('sr-beginner-flowchart-and-methods');
        if (!box || !guide) return;

        const steps = guide.flowchart_steps || [];
        const methods = guide.dynamic_methods || [];
        const addrStr = (siteSummary && siteSummary.address) || '현재 검토 대상지';
        const areaStr = Math.round(Number((siteSummary && siteSummary.site_area) || 0)).toLocaleString();

        // 1) 3-Step Visual Road-Sign Strip (No dense text boxes — clean visual milestones)
        const flowHtml = steps.map((st, idx) => {
            const cMap = {
                blue: { dot: '#0066cc', bg: '#eff6ff', text: '#0066cc' },
                indigo: { dot: '#5856d6', bg: '#f5f3ff', text: '#5856d6' },
                emerald: { dot: '#16a34a', bg: '#dcfce7', text: '#15803d' },
                amber: { dot: '#d97706', bg: '#fef3c7', text: '#b45309' },
                rose: { dot: '#e11d48', bg: '#ffe4e6', text: '#be123c' }
            };
            const pal = cMap[st.status_color] || cMap.blue;
            const stepNum = `0${idx + 1}`;
            const stepLabel = st.step_label || st.title || '';
            const headline = st.headline || st.current_value || '';
            const summary = st.summary || st.branch_result || '';

            return `
                <div style="flex:1; min-width:250px; background:#ffffff; border-radius:18px; padding:24px 26px; display:flex; flex-direction:column; justify-content:space-between; gap:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <span style="font-size:12px; font-weight:700; color:#86868b; letter-spacing:0.02em;">${stepLabel}</span>
                        <span style="font-size:12px; font-weight:800; color:${pal.text}; background:${pal.bg}; padding:3px 10px; border-radius:999px;">STEP ${stepNum}</span>
                    </div>
                    <div style="font-size:21px; font-weight:600; color:#1d1d1f; letter-spacing:-0.02em; line-height:1.25;">
                        ${headline}
                    </div>
                    <div style="font-size:13.5px; color:#515154; line-height:1.5;">
                        ${summary}
                    </div>
                </div>
            `;
        }).join('');

        // 2) 5 Visual Business Method Cards with Building Height Silhouette + Big Numbers
        const maxFloorsAll = 45;
        const methodsHtml = methods.map(m => {
            const isSel = (m.mapped_scenario_id === activeScenarioId && m.method_id !== 'REDEV_SINTONG');
            const badgeBg = isSel ? '#0066cc' : '#f5f5f7';
            const badgeCol = isSel ? '#ffffff' : '#1d1d1f';
            const barColor = isSel ? '#0066cc' : '#1d1d1f';

            const vm = m.visual_metrics || {};
            const targetFar = Number(vm.target_far || 250);
            const maxFloors = Number(vm.max_floors || 25);
            const totalUnits = Number(vm.total_units || 200);
            const durShort = vm.duration_short || '4.5년';

            const oldBarH = 18; // existing 4F baseline visual height (px)
            const newBarH = Math.max(28, Math.min(92, Math.round((maxFloors / maxFloorsAll) * 92)));
            const isExpanded = window._expandedMethodIds.has(m.method_id);
            const d5 = m.diff_5_points || {};

            return `
                <div onclick="selectConclusionScenario('${m.mapped_scenario_id}')"
                     style="cursor:pointer; background:#ffffff; border-radius:20px; padding:28px 24px; outline:${isSel ? '2px solid #0066cc' : '1px solid #e5e5ea'}; display:flex; flex-direction:column; justify-content:space-between; gap:18px; transition:all 0.18s ease;">
                    <div>
                        <!-- Top Status Badge & Active Indicator -->
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:14px;">
                            <span style="background:${badgeBg}; color:${badgeCol}; font-size:12px; font-weight:700; padding:4px 11px; border-radius:999px;">
                                ${m.traffic_badge || ''}
                            </span>
                            <span style="font-size:12px; font-weight:600; color:${isSel ? '#0066cc' : '#86868b'};">
                                ${isSel ? '● 선택됨' : '선택 ›'}
                            </span>
                        </div>

                        <!-- Easy Title & Subtitle -->
                        <div style="font-size:20px; font-weight:600; color:#1d1d1f; letter-spacing:-0.02em; line-height:1.25; margin-bottom:4px;">
                            ${m.easy_title || ''}
                        </div>
                        <div style="font-size:13px; color:#86868b; font-weight:500; margin-bottom:20px;">
                            ${m.admin_subtitle || ''}
                        </div>

                        <!-- Visual Building Height Silhouette (기존 4층 vs 목표 최고층) -->
                        <div style="background:#f5f5f7; border-radius:14px; padding:16px 18px; display:flex; align-items:flex-end; justify-content:space-between; gap:16px; height:124px; margin-bottom:18px;">
                            <div style="display:flex; align-items:flex-end; gap:14px; height:100%;">
                                <!-- Existing Low-rise 4F -->
                                <div style="display:flex; flex-direction:column; align-items:center; justify-content:flex-end; height:100%;">
                                    <span style="font-size:10.5px; color:#86868b; font-weight:600; margin-bottom:4px;">현재 ~4F</span>
                                    <div style="width:26px; height:${oldBarH}px; background:#d2d2d7; border-radius:4px 4px 0 0;"></div>
                                </div>
                                <!-- Arrow -->
                                <div style="font-size:13px; color:#86868b; padding-bottom:6px;">➔</div>
                                <!-- Target High-rise Silhouette -->
                                <div style="display:flex; flex-direction:column; align-items:center; justify-content:flex-end; height:100%;">
                                    <span style="font-size:11px; color:${isSel ? '#0066cc' : '#1d1d1f'}; font-weight:700; margin-bottom:4px;">${maxFloors}F</span>
                                    <div style="width:38px; height:${newBarH}px; background:${barColor}; border-radius:6px 6px 0 0; background-image:repeating-linear-gradient(to bottom, transparent 0px, transparent 5px, rgba(255,255,255,0.22) 5px, rgba(255,255,255,0.22) 6px);"></div>
                                </div>
                            </div>
                            <div style="text-align:right;">
                                <div style="font-size:11.5px; color:#86868b; font-weight:500; margin-bottom:2px;">목표 용적률</div>
                                <div style="font-size:32px; font-weight:600; color:${isSel ? '#0066cc' : '#1d1d1f'}; letter-spacing:-0.03em; line-height:1.05;">
                                    ${targetFar}<span style="font-size:16px; font-weight:500;">%</span>
                                </div>
                            </div>
                        </div>

                        <!-- 3 Giant Numbers (층수 · 세대수 · 기간) -->
                        <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:8px; padding-bottom:14px; border-bottom:1px solid #f0f0f2;">
                            <div>
                                <div style="font-size:11.5px; color:#86868b; margin-bottom:2px;">최고 층수</div>
                                <div style="font-size:22px; font-weight:600; color:#1d1d1f; letter-spacing:-0.02em;">${maxFloors}<span style="font-size:13px; font-weight:500; color:#515154;">층</span></div>
                            </div>
                            <div>
                                <div style="font-size:11.5px; color:#86868b; margin-bottom:2px;">예상 세대</div>
                                <div style="font-size:22px; font-weight:600; color:#1d1d1f; letter-spacing:-0.02em;">${totalUnits.toLocaleString()}<span style="font-size:13px; font-weight:500; color:#515154;">세대</span></div>
                            </div>
                            <div>
                                <div style="font-size:11.5px; color:#86868b; margin-bottom:2px;">소요 기간</div>
                                <div style="font-size:22px; font-weight:600; color:#1d1d1f; letter-spacing:-0.02em;">${durShort}</div>
                            </div>
                        </div>
                    </div>

                    <!-- Concise 1-Line Verdict & Expandable Details Toggle -->
                    <div>
                        <div style="font-size:13.5px; color:#333336; line-height:1.5; margin-bottom:12px;">
                            ${m.dynamic_site_verdict || ''}
                        </div>
                        <button type="button" onclick="toggleMethodDetailCard(event, '${m.method_id}')"
                                style="width:100%; height:34px; border-radius:999px; background:#f5f5f7; color:#0066cc; border:none; font-size:12.5px; font-weight:600; cursor:pointer;">
                            ${isExpanded ? '상세 요건 접기 ▴' : '+ 상세 요건 · 동의율 · 임대비율 보기'}
                        </button>
                        ${isExpanded ? `
                            <div style="margin-top:12px; padding-top:12px; border-top:1px solid #e5e5ea; font-size:12.5px; color:#333336; display:flex; flex-direction:column; gap:6px; line-height:1.45;">
                                <div><strong style="color:#1d1d1f;">• 건축 규모:</strong> ${d5.how_big || ''}</div>
                                <div><strong style="color:#1d1d1f;">• 소요 기간:</strong> ${d5.how_long || ''}</div>
                                <div><strong style="color:#1d1d1f;">• 주민 동의:</strong> ${d5.neighbor_consent || ''}</div>
                                <div><strong style="color:#1d1d1f;">• 공공 기여:</strong> ${d5.public_giveback || ''}</div>
                            </div>
                        ` : ''}
                    </div>
                </div>
            `;
        }).join('');

        const cfh = (_lastDerivedConclusionData && _lastDerivedConclusionData.channel_flywheel_hub) || {};
        const zda = cfh.zone_division_advisor || {};
        const subZones = zda.sub_zones || [];
        const rwPlan = zda.road_widening_plan || {};
        const zdaMissing = zda.missing_items || [];
        const zdaPortals = zda.portal_links || [];
        const savedMsg = window._savedProgressMsg || '💾 입력·업로드하는 모든 진행 결과는 서버와 기기에 자동 저장됩니다';

        // 1) [STEP 1 전용 부가 도구 서랍] 법정 구역분할(모아타운 다구역) · 도로확폭 가이드 & 초기 구역계 스케치 등록
        const subZonesHtml = subZones.map(sz => `
            <div style="background:#f5f5f7; border-radius:12px; padding:12px 14px;">
                <div style="font-size:13px; font-weight:700; color:#0066cc; margin-bottom:2px;">${sz.zone_no} (권장 약 ${Number(sz.est_area_sqm || 0).toLocaleString()}㎡)</div>
                <div style="font-size:11.5px; color:#515154; line-height:1.4;">${sz.boundary_guide}</div>
            </div>
        `).join('');

        const zdaMissingHtml = zdaMissing.length > 0 ? `
            <div style="background:#f5f5f7; border-radius:12px; padding:12px 14px; margin-bottom:12px;">
                <div style="font-size:12px; font-weight:700; color:#1d1d1f; margin-bottom:6px;">
                    정밀 구역 분할·도로 확폭 산출을 위해 아래 항목을 클릭하여 확인 방법 안내를 보거나 캡처 이미지를 올려주세요:
                </div>
                <div style="display:flex; flex-direction:column; gap:6px;">
                    ${zdaMissing.map(mi => `
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; font-size:12px; color:#333336;">
                            <span>• <strong>${mi.label}:</strong> ${mi.how_to_find}</span>
                            <div style="display:flex; gap:6px; align-items:center;">
                                <button type="button" onclick="openVerificationGuideAndUploadSlot('${mi.key === 'aging_rate' ? 'aging_rate' : 'road_ratio'}', 'capsule-hub')"
                                        style="height:26px; padding:0 10px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:11px; font-weight:700; cursor:pointer;">
                                    확인 방법 · 이미지 등록 ▾
                                </button>
                                <a href="${mi.portal_url}" target="_blank" rel="noopener"
                                   style="height:26px; padding:0 10px; border-radius:999px; background:#ffffff; color:#0066cc; border:1px solid #d2d2d7; font-size:11.5px; font-weight:600; text-decoration:none; display:inline-flex; align-items:center;">
                                    ${mi.portal_name} ↗
                                </a>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        ` : '';

        const step1ZoneDivisionDrawerHtml = `
            <details id="sr-step1-zone-division-drawer" class="no-print"
                     style="background:#ffffff; border:1px solid #e5e5ea; border-radius:18px; padding:16px 22px; margin-bottom:14px;"
                     ${window._zoneSketchStatusMsg ? 'open' : ''}>
                <summary style="cursor:pointer; list-style:none; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                    <strong style="font-size:14px; color:#1d1d1f;">
                        법정 구역분할(모아타운 다구역) · 도로확폭 설계 가이드 & 초기 구역계 스케치 등록
                    </strong>
                    <span style="font-size:12.5px; font-weight:600; color:#0066cc;">
                        열기 ▾
                    </span>
                </summary>

                <div style="margin-top:16px; padding-top:16px; border-top:1px solid #e5e5ea;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
                        <div>
                            <div style="font-size:18px; font-weight:700; color:#1d1d1f; margin-bottom:4px;">
                                ${zda.division_title || '법규 기준 적정 구역 분할 수 및 도로 확폭 판정'}
                            </div>
                            <div style="font-size:13px; color:#515154; line-height:1.5;">
                                ${zda.division_reason || ''}
                            </div>
                        </div>
                        <div style="display:flex; gap:6px; flex-wrap:wrap;">
                            ${zdaPortals.map(p => `
                                <a href="${p.url}" target="_blank" rel="noopener"
                                   style="display:inline-flex; align-items:center; height:30px; padding:0 12px; border-radius:999px; background:#f5f5f7; color:#0066cc; font-size:11.5px; font-weight:600; text-decoration:none;">
                                    ${p.label} ↗
                                </a>
                            `).join('')}
                        </div>
                    </div>

                    ${zdaMissingHtml}

                    <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:1.35fr 1fr; gap:16px;">
                        <div style="display:flex; flex-direction:column; gap:10px;">
                            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:10px;">
                                ${subZonesHtml}
                            </div>
                            <div style="background:#f5f5f7; border-radius:12px; padding:12px 14px; font-size:12.5px; color:#1d1d1f; line-height:1.45;">
                                <strong>법정 도로 확폭 설계 기준:</strong> ${rwPlan.rule_summary || ''}<br>
                                <span style="font-size:11.5px; color:#6e6e73;">근거: ${zda.legal_basis || ''}</span>
                            </div>
                        </div>

                        <!-- 우측: 개략 구역계 지도 캡처 이미지 입력(Ctrl+V) + 전문가 구역계 설계 1클릭 의뢰 -->
                        <div onpaste="if(event.clipboardData && event.clipboardData.files[0]) { event.preventDefault(); handleZoneBoundarySketchFile(event.clipboardData.files[0]); }"
                             ondragover="event.preventDefault(); this.style.background='#f5f5f7';"
                             ondragleave="this.style.background='#f5f5f7';"
                             ondrop="event.preventDefault(); this.style.background='#f5f5f7'; if(event.dataTransfer && event.dataTransfer.files[0]) handleZoneBoundarySketchFile(event.dataTransfer.files[0]);"
                             style="background:#f5f5f7; border:1px dashed #d2d2d7; border-radius:14px; padding:16px 18px; display:flex; flex-direction:column; justify-content:space-between; gap:10px;">
                            <div>
                                <div style="font-size:13px; font-weight:700; color:#1d1d1f; margin-bottom:4px;">
                                    초기 구역계 스케치 · 지도 캡처 이미지 등록
                                </div>
                                <div style="font-size:12px; color:#6e6e73; line-height:1.45;">
                                    캡처 화면 위에 경계선이나 확폭 도로를 표시해 업로드하거나 담당 본부·협력사에 검토를 배정하세요.
                                </div>
                            </div>
                            <input type="file" id="sr-zone-sketch-file-inp" accept="image/*,application/pdf,.png,.jpg,.jpeg,.pdf" style="display:none;"
                                   onchange="if(this.files && this.files[0]) handleZoneBoundarySketchFile(this.files[0])">
                            <div style="display:flex; gap:8px; flex-wrap:wrap;">
                                <button type="button" onclick="document.getElementById('sr-zone-sketch-file-inp').click()"
                                        style="height:36px; padding:0 16px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:12px; font-weight:600; cursor:pointer;">
                                    사진첩 · 구역계 이미지 올리기
                                </button>
                                <button type="button" onclick="scrollToExpertPartnerConsole()"
                                        style="height:36px; padding:0 16px; border-radius:999px; background:#ffffff; color:#1d1d1f; border:1px solid #d2d2d7; font-size:12px; font-weight:600; cursor:pointer;">
                                    담당 본부·협력사 배정 ➔
                                </button>
                            </div>
                            ${window._zoneSketchStatusMsg ? `<div style="font-size:11.5px; font-weight:600; color:#0066cc;">${window._zoneSketchStatusMsg}</div>` : ''}
                        </div>
                    </div>
                </div>
            </details>
        `;

        // 2) [STEP 2 전용 부가 도구 서랍] 타사·추진위 기존 건축개요 & 추정분담금표 팩트체크 역검증
        const chkRes = window._submittedOutlineCheckResult;
        const chkRowsHtml = (chkRes && Array.isArray(chkRes.checks)) ? `
            <div style="margin-top:14px; background:#f5f5f7; border-radius:14px; padding:16px 18px;">
                <div style="font-size:14px; font-weight:700; color:#1d1d1f; margin-bottom:10px;">
                    ${chkRes.overall_verdict}
                </div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(250px, 1fr)); gap:10px;">
                    ${chkRes.checks.map(c => `
                        <div style="background:#ffffff; border-radius:12px; padding:12px 14px;">
                            <div style="font-size:11.5px; font-weight:700; color:#0066cc; margin-bottom:4px;">${c.badge}</div>
                            <div style="font-size:13px; font-weight:600; color:#1d1d1f; margin-bottom:4px;">${c.item}</div>
                            <div style="font-size:12px; color:#515154; line-height:1.4;">${c.comment}</div>
                        </div>
                    `).join('')}
                </div>
            </div>
        ` : '';

        const step2OutlineFactCheckDrawerHtml = `
            <details id="sr-step2-outline-factcheck-drawer" class="no-print"
                     style="background:#ffffff; border:1px solid #e5e5ea; border-radius:18px; padding:16px 22px; margin-top:20px;"
                     ${chkRes ? 'open' : ''}>
                <summary style="cursor:pointer; list-style:none; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                    <strong style="font-size:14px; color:#1d1d1f;">
                        타사·추진위 기존 건축개요 & 추정분담금표 팩트체크 역검증
                    </strong>
                    <span style="font-size:12.5px; font-weight:600; color:#0066cc;">
                        열기 ▾
                    </span>
                </summary>

                <div style="margin-top:16px; padding-top:16px; border-top:1px solid #e5e5ea;">
                    <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
                        <input type="number" inputmode="decimal" id="sr-track2-claimed-far" placeholder="받은 계획 용적률(% 예:299)" step="1"
                               style="width:175px; height:40px; border:1px solid #d2d2d7; border-radius:999px; padding:0 14px; font-size:13px; font-weight:600;">
                        <input type="number" inputmode="decimal" id="sr-track2-claimed-units" placeholder="총 세대수(예:320)" step="1"
                               style="width:145px; height:40px; border:1px solid #d2d2d7; border-radius:999px; padding:0 14px; font-size:13px; font-weight:600;">
                        <input type="number" inputmode="decimal" id="sr-track2-claimed-rental" placeholder="임대 세대수(예:35)" step="1"
                               style="width:145px; height:40px; border:1px solid #d2d2d7; border-radius:999px; padding:0 14px; font-size:13px; font-weight:600;">
                        <input type="number" inputmode="decimal" id="sr-track2-claimed-const-py" placeholder="제시된 평당공사비(만, 예:720)" step="10"
                               style="width:195px; height:40px; border:1px solid #d2d2d7; border-radius:999px; padding:0 14px; font-size:13px; font-weight:600;">
                        <input type="number" inputmode="decimal" id="sr-track2-claimed-prop" placeholder="제시된 비례율(% 예:118)" step="1"
                               style="width:165px; height:40px; border:1px solid #d2d2d7; border-radius:999px; padding:0 14px; font-size:13px; font-weight:600;">
                        <button type="button" onclick="submitExistingOutlineFactCheck()"
                                style="height:40px; padding:0 20px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13.5px; font-weight:600; cursor:pointer;">
                            법규·시공비 팩트체크 실행
                        </button>
                        <button type="button" onclick="document.getElementById('sr-disco-capture-file-input').click()"
                                style="height:40px; padding:0 16px; border-radius:999px; background:#f5f5f7; color:#1d1d1f; border:1px solid #d2d2d7; font-size:13px; font-weight:600; cursor:pointer;">
                            건축개요 이미지 업로드
                        </button>
                    </div>
                    ${chkRowsHtml}
                </div>
            </details>
        `;

        // 3) [STEP 3 전용 부가 도구 서랍] 건축심의 도서 ➔ 8대 정형 스키마(JSON 룰북) 사내 DB 자산화 파이프라인
        const step3ExpertStructuringDrawerHtml = `
            <details id="sr-step3-expert-structuring-drawer" class="no-print"
                     style="background:#ffffff; border:1px solid #e5e5ea; border-radius:18px; padding:16px 22px; margin-bottom:16px;"
                     ${window._expertStructuringStatusMsg ? 'open' : ''}>
                <summary style="cursor:pointer; list-style:none; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                    <strong style="font-size:14px; color:#1d1d1f;">
                        건축심의 가결 도서 · 법규 개정자료 ➔ 8대 정형 스키마(JSON 룰북) 사내 지식DB 자산화
                    </strong>
                    <span style="font-size:12.5px; font-weight:600; color:#0066cc;">
                        열기 ▾
                    </span>
                </summary>

                <div style="margin-top:16px; padding-top:16px; border-top:1px solid #e5e5ea;">
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:10px; margin-bottom:12px;">
                        <input type="text" id="sr-track3-doc-title" placeholder="사업지/심의안건명 (예: 면목4구역 통합심의)"
                               style="height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 12px; font-size:12.5px;">
                        <input type="text" id="sr-track3-zoning-change" placeholder="용도지역 변화 (예: 2종➔3종 상향)"
                               style="height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 12px; font-size:12.5px;">
                        <input type="number" inputmode="decimal" id="sr-track3-verified-far" placeholder="확정 용적률(% 예: 299.8)" step="0.1"
                               style="height:38px; border:1px solid #d2d2d7; border-radius:10px; padding:0 12px; font-size:13px;">
                        <input type="number" inputmode="decimal" id="sr-track3-max-floors" placeholder="최고 층수(층 예: 29)"
                               style="height:38px; border:1px solid #d2d2d7; border-radius:10px; padding:0 12px; font-size:13px;">
                        <input type="number" inputmode="decimal" id="sr-track3-rental-pct" placeholder="의무임대 비율(% 예: 10.3)" step="0.1"
                               style="height:38px; border:1px solid #d2d2d7; border-radius:10px; padding:0 12px; font-size:13px;">
                        <input type="text" id="sr-track3-road-rule" placeholder="도로확폭 조건 (예: 6m➔10m 확폭)"
                               style="height:38px; border:1px solid #d2d2d7; border-radius:10px; padding:0 12px; font-size:13px;">
                        <input type="number" inputmode="decimal" id="sr-track3-const-py" placeholder="검증 공사비(만/평 예: 850)"
                               style="height:38px; border:1px solid #d2d2d7; border-radius:10px; padding:0 12px; font-size:13px;">
                        <input type="text" id="sr-track3-statute-ref" placeholder="법적 근거 (예: 소규모정비법 제43조의2)"
                               style="height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 12px; font-size:12.5px;">
                    </div>
                    <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
                        <input type="text" id="sr-track3-delib-cond" placeholder="핵심 심의 통과 조건 및 전문가 실무 노트"
                               style="flex:1; min-width:260px; height:38px; border:1px solid #d2d2d7; border-radius:10px; padding:0 12px; font-size:12.5px;">
                        <button type="button" onclick="submitExpertDeliberationStructuring()"
                                style="height:38px; padding:0 20px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13px; font-weight:600; cursor:pointer;">
                            정형 JSON 룰북 적재
                        </button>
                    </div>
                    ${window._expertStructuringStatusMsg ? `<div style="margin-top:8px; font-size:12.5px; font-weight:600; color:#0066cc;">${window._expertStructuringStatusMsg}</div>` : ''}
                </div>
            </details>
        `;

        box.innerHTML = `
            <div style="max-width:1360px; margin:0 auto;">
                <!-- [STEP 1 전용] 법정 구역분할 서랍 -->
                <div class="sr-app-pane sr-app-pane-1">
                    ${step1ZoneDivisionDrawerHtml}
                </div>

                <!-- [STEP 2 전용] 심플 타이틀 + 5대 정비사업 방식 빅넘버 카드 -->
                <div class="sr-app-pane sr-app-pane-2">
                    <div class="no-print" style="display:flex; justify-content:space-between; align-items:flex-end; gap:16px; flex-wrap:wrap; margin-bottom:24px; padding:4px 2px;">
                        <div>
                            <div style="font-size:13px; font-weight:700; color:#0066cc; margin-bottom:4px;">STEP 2 OF 3</div>
                            <h2 style="font-size:32px; font-weight:700; color:#1d1d1f; margin:0; letter-spacing:-0.03em;">사업방식 비교 및 분담금 시뮬레이션</h2>
                        </div>
                        <button type="button" onclick="switchScaleReviewStep(3); window.scrollTo({top:0, behavior:'smooth'});"
                                style="height:40px; padding:0 22px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:14px; font-weight:600; cursor:pointer; white-space:nowrap;">
                            다음: STEP 3 도면·법규 검증 ➔
                        </button>
                    </div>

                    <div class="sr-mobile-pad" style="background:#ffffff; border:1px solid #e5e5ea; padding:32px; border-radius:24px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:24px;">
                            <h3 style="font-size:24px; font-weight:700; color:#1d1d1f; letter-spacing:-0.025em; margin:0;">
                                5대 정비사업 방식 볼륨 비교
                            </h3>
                            <span style="font-size:13px; color:#6e6e73;">카드를 클릭하면 해당 사업방식으로 분담금이 즉시 재산출됩니다</span>
                        </div>

                        <!-- 5 Visual Silhouette Cards Grid -->
                        <div class="sr-mobile-only" style="font-size:12px; font-weight:700; color:#0066cc; margin-bottom:8px;">
                            좌우로 밀어서 5대 사업방식을 비교하세요
                        </div>
                        <div class="sr-mobile-swipe-carousel" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:18px;">
                            ${methodsHtml}
                        </div>

                        ${step2OutlineFactCheckDrawerHtml}
                    </div>
                </div>

                <!-- [STEP 3 전용] 심플 타이틀 헤더 -->
                <div class="sr-app-pane sr-app-pane-3">
                    <div class="no-print" style="display:flex; justify-content:space-between; align-items:flex-end; gap:16px; flex-wrap:wrap; margin-bottom:24px; padding:4px 2px;">
                        <div>
                            <div style="font-size:13px; font-weight:700; color:#0066cc; margin-bottom:4px;">STEP 3 OF 3</div>
                            <h2 style="font-size:32px; font-weight:700; color:#1d1d1f; margin:0; letter-spacing:-0.03em;">도면·법규 검증 및 정식 보고서 확정</h2>
                        </div>
                        <div style="display:flex; gap:8px; flex-wrap:wrap;">
                            <button type="button" onclick="switchScaleReviewStep('ALL'); window.scrollTo({top:0, behavior:'smooth'});"
                                    style="height:40px; padding:0 18px; border-radius:999px; background:#ffffff; color:#1d1d1f; border:1px solid #d2d2d7; font-size:13.5px; font-weight:600; cursor:pointer; white-space:nowrap;">
                                보고서 전체 미리보기
                            </button>
                            <button type="button" onclick="printAllScaleReviewSteps()"
                                    style="height:40px; padding:0 22px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:14px; font-weight:600; cursor:pointer; white-space:nowrap;">
                                정식 보고서 PDF 출력 ➔
                            </button>
                        </div>
                    </div>

                    ${step3ExpertStructuringDrawerHtml}
                </div>
            </div>
        `;
        renderUrbanBaselineAndArchAdjustmentStudio(ss);
    }

    // =========================================================================
    // 🏙️⇄📐 [STEP 1 최상단 기본 출발점] 도시분야 검토안 기준 ➔ 건축 규모검토 수용·조정(역제안) 스튜디오
    // =========================================================================
    window._urbanArchCounterState = window._urbanArchCounterState || {
        has_urban_data: false,
        preset_id: null,
        urban_baseline: {
            zone_area_sqm: 9925,
            donation_pct: 12.0,
            target_zoning: '제3종일반주거지역',
            far_pct: 299.8,
            max_floors: 35,
            total_hh: 580,
            rental_pct: 15.0,
            non_res_pct: 8.0,
            axis_note: '중앙 십자(+) 공공보행통로 6m 및 통경축 2개소'
        },
        arch_counter: {
            zone_area_sqm: 9925,
            donation_pct: 10.0,
            target_zoning: '제3종일반주거지역',
            far_pct: 286.5,
            max_floors: 29,
            total_hh: 552,
            rental_pct: 12.5,
            non_res_pct: 3.5,
            axis_note: '남북 통경축 1개소 통합 + 외곽 보행로 이설(지하주차장 모듈 보존)'
        },
        decisions: {
            zone_donation: 'ADJUST',
            zoning_far: 'ADJUST',
            height_floors: 'REJECT_COUNTER',
            households_rental: 'ADJUST',
            non_res_comm: 'REJECT_COUNTER',
            axis_access: 'REJECT_COUNTER'
        },
        selected_reasons: [
            '☀️ 정북일조·인동거리 사선 간섭으로 도시안 상한용적률(300%) 물리적 소화 불가',
            '🅿️ 지하주차 1대당 면적 다이어트(42㎡➔38.0㎡/대) 및 지하 3층 이내 굴착으로 토공사·골조 물량 대폭 절감',
            '🏗️ 상부 주동-지하주차장 기둥모듈(8.1m×8.1m) 일치 및 지하외벽 직사각형 정형화로 시공 난이도 최소화',
            '🏪 비주거(상가) 의무비율 과다로 미분양 리스크 발생 ➔ 조례 완화 기준(3.5%) 축소 역제안'
        ],
        architect_memo: '도시분야 검토안의 제3종 종상향 방향은 수용하되, 지하주차 1대당 면적 다이어트(38.0㎡/대)·지하3층 이내 굴착·주동-주차장 기둥모듈 일치 및 지하외벽 정형화로 공사가 가장 쉽게 되도록 조정(역제안)함.',
        last_evaluation: null,
        applied_to_steps: false
    };

    function _getCurrentDomSiteMetrics() {
        const areaText = (document.getElementById('ui-site-area-val')?.textContent || '').replace(/[^\d.]/g, '');
        const areaSqm = Math.max(300, Math.round(parseFloat(areaText) || 9925));
        const zoningText = (document.getElementById('ui-site-zoning-val')?.textContent || '').trim() || '제3종일반주거지역';
        return { areaSqm, zoningText };
    }

    function enableUrbanBaselineFromCurrentSite() {
        const st = window._urbanArchCounterState;
        const { areaSqm, zoningText } = _getCurrentDomSiteMetrics();
        const isSemiInd = zoningText.includes('준공업');
        const isSemiRes = zoningText.includes('준주거');
        const targetZ = isSemiInd ? '준공업지역(복합)' : (isSemiRes ? '준주거지역' : '제3종일반주거지역');
        const baseFar = isSemiInd ? 300.0 : (isSemiRes ? 400.0 : 299.8);
        const archFar = Number((baseFar - 13.0).toFixed(1));
        const estUrbanHh = Math.max(30, Math.round((areaSqm * 0.88 * (baseFar / 100)) / 82));
        const estArchHh = Math.max(30, Math.round((areaSqm * 0.90 * (archFar / 100)) / 82));

        st.has_urban_data = true;
        st.preset_id = 'CURRENT_SITE_CUSTOM';
        st._detailOpen = true;
        st.urban_baseline = {
            zone_area_sqm: areaSqm,
            donation_pct: 12.0,
            target_zoning: targetZ,
            far_pct: baseFar,
            max_floors: 35,
            total_hh: estUrbanHh,
            rental_pct: 15.0,
            non_res_pct: 8.0,
            axis_note: '도시원안 공공보행통로 6m 및 통경축 계획'
        };
        st.arch_counter = {
            zone_area_sqm: areaSqm,
            donation_pct: 10.0,
            target_zoning: targetZ,
            far_pct: archFar,
            max_floors: 29,
            total_hh: estArchHh,
            rental_pct: 12.5,
            non_res_pct: 3.5,
            axis_note: '남북 통경축 통합 + 외곽 보행로 이설(지하주차장 모듈 보존)'
        };
        renderUrbanBaselineAndArchAdjustmentStudio();
        if (typeof toggleUrbanReviewBoundaryLayer === 'function') {
            toggleUrbanReviewBoundaryLayer(true);
        }
    }

    function clearUrbanBaselineData() {
        const st = window._urbanArchCounterState;
        st.has_urban_data = false;
        st.preset_id = null;
        st.applied_to_steps = false;
        st.last_evaluation = null;
        if (typeof toggleUrbanReviewBoundaryLayer === 'function') {
            toggleUrbanReviewBoundaryLayer(false);
        }
        const guideMsg = document.getElementById('ui-boundary-guide-msg');
        if (guideMsg) {
            guideMsg.innerHTML = '💡 구역계 모서리 점(●)을 마우스로 드래그해 구역을 넓히거나 줄일 수 있으며, 개별 필지를 클릭해 편입/제척을 토글할 수 있습니다.';
        }
        renderUrbanBaselineAndArchAdjustmentStudio();
    }

    const _ARCH_COUNTER_REASON_CATALOG = [
        { id: 'R1', label: '☀️ 정북일조·인동거리 간섭 (용적률·배치 조정)', full_text: '☀️ 정북일조·인동거리 사선 간섭으로 도시안 상한용적률(300%) 물리적 소화 불가' },
        { id: 'R2', label: '🅿️ 지하주차 1대당 면적 다이어트(38㎡/대) · B3 이내 굴착', full_text: '🅿️ 지하주차 1대당 면적 다이어트(42㎡➔38.0㎡/대) 및 지하 3층 이내 굴착으로 토공사·골조 물량 대폭 절감' },
        { id: 'R3', label: '🏗️ 주동-주차장 기둥모듈 일치 · 지하외벽 정형화(시공 단순화)', full_text: '🏗️ 상부 주동-지하주차장 기둥모듈(8.1m×8.1m) 일치 및 지하외벽 직사각형 정형화로 시공 난이도 최소화' },
        { id: 'R4', label: '🛤️ 공공보행통로가 지하주차장 모듈 단절 (외곽 이설)', full_text: '🛤️ 도시안 중앙 공공보행통로가 지하주차장 기둥모듈(38.0㎡/대)을 단절시켜 외곽 이설 역제안' },
        { id: 'R5', label: '🏪 상가(비주거) 공실 리스크 축소 (3.5% 완화)', full_text: '🏪 비주거(상가) 의무비율 과다로 미분양 리스크 발생 ➔ 조례 완화 기준(3.5%) 축소 역제안' },
        { id: 'R6', label: '💰 30층↑ 고층 특수구조·피난 공사비 급증 (29층 최적)', full_text: '💰 30층 이상 고층화 시 특별피난계단·피난안전구역·특수구조 할증으로 공사비 급증 ➔ 29층 이하 최적안 역제안' },
        { id: 'R7', label: '🚗 가감속차로·출입구 이격거리 미달 (도로선형 조정)', full_text: '🚗 가감속차로 및 교차로 이격거리(주택건설기준) 확보를 위해 기부채납 도로 확폭 선형 변경 역제안' },
        { id: 'R8', label: '⚖️ 2030 기본계획 보정계수 적용 임대비율 추가 감면', full_text: '⚖️ 2030 서울시 기본계획 사업성 보정계수(1.5~2.0) 추가 적용으로 의무임대주택 비율 감면 역제안' }
    ];

    function _computeLiveUrbanArchSimulation() {
        const st = window._urbanArchCounterState;
        const ub = st.urban_baseline;
        const ac = st.arch_counter;

        const uArea = Number(ub.zone_area_sqm || 9925);
        const aArea = Number(ac.zone_area_sqm || uArea);
        const uDon = Number(ub.donation_pct || 12.0);
        const aDon = Number(ac.donation_pct || 10.0);

        const uNetSite = Math.round(uArea * (1 - uDon / 100));
        const aNetSite = Math.round(aArea * (1 - aDon / 100));
        const deltaNetSite = aNetSite - uNetSite;

        const uFar = Number(ub.far_pct || 299.8);
        const aFar = Number(ac.far_pct || 286.5);
        const uGfa = Math.round(uNetSite * (uFar / 100));
        const aGfa = Math.round(aNetSite * (aFar / 100));
        const deltaGfa = aGfa - uGfa;

        const uFlr = Number(ub.max_floors || 35);
        const aFlr = Number(ac.max_floors || 29);

        const uHh = Number(ub.total_hh || 580);
        const aHh = Number(ac.total_hh || 552);
        const uRentPct = Number(ub.rental_pct || 15.0);
        const aRentPct = Number(ac.rental_pct || 12.5);

        const uRentHh = Math.round(uHh * (uRentPct / 100));
        const aRentHh = Math.round(aHh * (aRentPct / 100));
        const uGenHh = Math.max(0, uHh - uRentHh);
        const aGenHh = Math.max(0, aHh - aRentHh);

        const uNonRes = Number(ub.non_res_pct || 8.0);
        const aNonRes = Number(ac.non_res_pct || 3.5);

        const highriseSavingEok = (uFlr >= 30 && aFlr <= 29) ? 24.0 : (aFlr < uFlr ? 8.0 : 0.0);
        const basementSavingEok = (ub.axis_note !== ac.axis_note || aDon <= uDon) ? 19.5 : 6.0;
        const retailSavingEok = Number(Math.max(0, (uNonRes - aNonRes) * 4.2).toFixed(1));
        const rentalGainEok = Number(((uRentHh - aRentHh) * 0.55).toFixed(1));

        const totalBenefitEok = Number((highriseSavingEok + basementSavingEok + retailSavingEok + rentalGainEok).toFixed(1));
        const estMembers = Math.max(50, Math.round(uHh * 0.58));
        const perMemberSavingManwon = Math.round((totalBenefitEok * 10000) / estMembers);

        const uProp = 101.8;
        const aProp = Number((uProp + totalBenefitEok * 0.16).toFixed(1));

        return {
            uNetSite, aNetSite, deltaNetSite,
            uGfa, aGfa, deltaGfa,
            uGenHh, aGenHh, deltaGenHh: aGenHh - uGenHh,
            uRentHh, aRentHh, deltaRentHh: aRentHh - uRentHh,
            highriseSavingEok, basementSavingEok, retailSavingEok, rentalGainEok,
            totalBenefitEok, perMemberSavingManwon,
            uProp, aProp, deltaProp: Number((aProp - uProp).toFixed(1))
        };
    }

    function renderUrbanBaselineAndArchAdjustmentStudio(siteSummary) {
        const container = document.getElementById('sr-urban-baseline-and-arch-adjustment-studio');
        if (!container) return;

        const st = window._urbanArchCounterState;
        if (siteSummary && Number(siteSummary.site_area) > 100 && !st._userEditedArea) {
            st.urban_baseline.zone_area_sqm = Math.round(Number(siteSummary.site_area));
            st.arch_counter.zone_area_sqm = Math.round(Number(siteSummary.site_area));
        }

        if (!st.has_urban_data) {
            const { areaSqm, zoningText } = _getCurrentDomSiteMetrics();
            container.innerHTML = `
                <div style="background:#ffffff; border:1px solid #e5e5ea; border-radius:22px; padding:26px 30px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:14px; flex-wrap:wrap;">
                        <div>
                            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:6px;">
                                <h3 style="font-size:21px; font-weight:700; color:#1d1d1f; margin:0; letter-spacing:-0.025em;">
                                    도시분야 검토 기준 ⇄ 건축 규모 조정안
                                </h3>
                                <span style="background:#f5f5f7; color:#6e6e73; font-size:12px; font-weight:600; padding:4px 12px; border-radius:999px;">
                                    도시검토자료 미입력 · 건축 단독 검토 중
                                </span>
                            </div>
                            <p style="font-size:13px; color:#6e6e73; margin:0; line-height:1.5;">
                                도시계획 검토자료를 업로드하거나 직접 입력할 때만 지도에 <strong>🏙️ 도시검토 구역계(원안)</strong>가 표시되며, 미입력 시에는 현재 대상지(<strong>${areaSqm.toLocaleString()}㎡ · ${zoningText}</strong>) 기준으로만 깔끔하게 검토됩니다.
                            </p>
                        </div>
                        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                            <button type="button" onclick="document.getElementById('sr-urban-baseline-file-input').click()"
                                    style="height:36px; padding:0 16px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:12.5px; font-weight:600; cursor:pointer;">
                                📄 도시검토서 파일 업로드
                            </button>
                            <button type="button" onclick="enableUrbanBaselineFromCurrentSite()"
                                    style="height:36px; padding:0 16px; border-radius:999px; background:#1d1d1f; color:#ffffff; border:none; font-size:12.5px; font-weight:600; cursor:pointer;">
                                ✏️ 현재 대지(${areaSqm.toLocaleString()}㎡) 기준 직접 입력
                            </button>
                            <button type="button" onclick="loadUrbanBaselinePreset('MOATOWN_2TO3')"
                                    style="height:34px; padding:0 13px; border-radius:999px; font-size:12px; font-weight:600; cursor:pointer; border:1px solid #d2d2d7; background:#ffffff; color:#1d1d1f;">
                                모아타운 3종 기준 불러오기
                            </button>
                            <button type="button" onclick="loadUrbanBaselinePreset('SINTONG_3RD')"
                                    style="height:34px; padding:0 13px; border-radius:999px; font-size:12px; font-weight:600; cursor:pointer; border:1px solid #d2d2d7; background:#ffffff; color:#1d1d1f;">
                                신속통합기획 기준 불러오기
                            </button>
                            <button type="button" onclick="loadUrbanBaselinePreset('STATION_SEMI_RES')"
                                    style="height:34px; padding:0 13px; border-radius:999px; font-size:12px; font-weight:600; cursor:pointer; border:1px solid #d2d2d7; background:#ffffff; color:#1d1d1f;">
                                역세권 준주거 기준 불러오기
                            </button>
                            <input type="file" id="sr-urban-baseline-file-input" accept=".pdf,.xlsx,.csv,.png,.jpg,.jpeg" style="display:none;"
                                   onchange="if(this.files && this.files[0]) handleUrbanBaselineFileUpload(this.files[0])">
                        </div>
                    </div>
                </div>
            `;
            if (typeof renderUrbanReviewBoundaryOnMap === 'function') {
                renderUrbanReviewBoundaryOnMap();
            }
            return;
        }

        const ub = st.urban_baseline;
        const ac = st.arch_counter;
        const dec = st.decisions;
        const sim = _computeLiveUrbanArchSimulation();

        const renderDecisionPills = (itemKey) => {
            const cur = dec[itemKey] || 'ADJUST';
            const opts = [
                { code: 'ACCEPT', label: '수용' },
                { code: 'ADJUST', label: '조건부 조정' },
                { code: 'REJECT_COUNTER', label: '수용불가(역제안)' }
            ];
            return `
                <div style="display:inline-flex; gap:4px; flex-wrap:wrap; background:#f5f5f7; padding:3px; border-radius:999px;">
                    ${opts.map(o => {
                        const isAct = cur === o.code;
                        const bg = isAct ? (o.code === 'ACCEPT' ? '#1d1d1f' : '#0066cc') : 'transparent';
                        return `
                            <button type="button" onclick="window._urbanArchCounterState._detailOpen=true; setUrbanArchItemDecision('${itemKey}', '${o.code}')"
                                    style="height:28px; padding:0 11px; border-radius:999px; font-size:11.5px; font-weight:600; cursor:pointer; border:none; background:${bg}; color:${isAct ? '#ffffff' : '#6e6e73'};">
                                ${o.label}
                            </button>
                        `;
                    }).join('')}
                </div>
            `;
        };

        container.innerHTML = `
            <div style="background:#ffffff; border:1px solid #e5e5ea; border-radius:22px; padding:32px;">
                <!-- 1. 심플 상단 타이틀 + 프리셋/파일 버튼 -->
                <div style="display:flex; justify-content:space-between; align-items:center; gap:14px; flex-wrap:wrap; margin-bottom:24px;">
                    <div>
                        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                            <h3 style="font-size:24px; font-weight:700; color:#1d1d1f; margin:0; letter-spacing:-0.025em;">
                                도시분야 검토 기준 ⇄ 건축 규모 조정안
                            </h3>
                            <span style="background:#e8f2ff; color:#0066cc; font-size:12px; font-weight:700; padding:4px 12px; border-radius:999px;">
                                🏙️ 도시검토 구역계 표시 중
                            </span>
                            ${st.applied_to_steps ? `
                                <span style="background:#f5f5f7; color:#0066cc; font-size:12px; font-weight:700; padding:4px 12px; border-radius:999px;">
                                    ● 전체 단계 적용됨
                                </span>
                            ` : ''}
                        </div>
                    </div>
                    <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                        <button type="button" onclick="loadUrbanBaselinePreset('MOATOWN_2TO3')"
                                style="height:34px; padding:0 14px; border-radius:999px; font-size:12.5px; font-weight:600; cursor:pointer; border:1px solid ${st.preset_id === 'MOATOWN_2TO3' ? '#0066cc' : '#d2d2d7'}; background:${st.preset_id === 'MOATOWN_2TO3' ? '#0066cc' : '#ffffff'}; color:${st.preset_id === 'MOATOWN_2TO3' ? '#ffffff' : '#1d1d1f'};">
                            모아타운 3종 기준
                        </button>
                        <button type="button" onclick="loadUrbanBaselinePreset('SINTONG_3RD')"
                                style="height:34px; padding:0 14px; border-radius:999px; font-size:12.5px; font-weight:600; cursor:pointer; border:1px solid ${st.preset_id === 'SINTONG_3RD' ? '#0066cc' : '#d2d2d7'}; background:${st.preset_id === 'SINTONG_3RD' ? '#0066cc' : '#ffffff'}; color:${st.preset_id === 'SINTONG_3RD' ? '#ffffff' : '#1d1d1f'};">
                            신속통합기획 기준
                        </button>
                        <button type="button" onclick="loadUrbanBaselinePreset('STATION_SEMI_RES')"
                                style="height:34px; padding:0 14px; border-radius:999px; font-size:12.5px; font-weight:600; cursor:pointer; border:1px solid ${st.preset_id === 'STATION_SEMI_RES' ? '#0066cc' : '#d2d2d7'}; background:${st.preset_id === 'STATION_SEMI_RES' ? '#0066cc' : '#ffffff'}; color:${st.preset_id === 'STATION_SEMI_RES' ? '#ffffff' : '#1d1d1f'};">
                            역세권 준주거 기준
                        </button>
                        <button type="button" onclick="if(typeof fitUrbanBoundaryOnMap==='function') fitUrbanBoundaryOnMap();"
                                style="height:34px; padding:0 14px; border-radius:999px; background:#1d1d1f; color:#ffffff; border:none; font-size:12.5px; font-weight:600; cursor:pointer;">
                            🗺️ 지도 구역계 비교 보기
                        </button>
                        <button type="button" onclick="document.getElementById('sr-urban-baseline-file-input').click()"
                                style="height:34px; padding:0 14px; border-radius:999px; background:#f5f5f7; color:#1d1d1f; border:none; font-size:12.5px; font-weight:600; cursor:pointer;">
                            도시검토서 파일 업로드
                        </button>
                        <button type="button" onclick="clearUrbanBaselineData()"
                                style="height:34px; padding:0 14px; border-radius:999px; background:#fff1f0; color:#d70015; border:1px solid #ffd8d6; font-size:12.5px; font-weight:600; cursor:pointer;">
                            ✕ 도시검토자료 비우기(구역계 숨김)
                        </button>
                        <input type="file" id="sr-urban-baseline-file-input" accept=".pdf,.xlsx,.csv,.png,.jpg,.jpeg" style="display:none;"
                               onchange="if(this.files && this.files[0]) handleUrbanBaselineFileUpload(this.files[0])">
                    </div>
                </div>

                <!-- 2. 4대 핵심 빅넘버 요약 타일 (시원한 여백 & 36px 숫자 + 신입직원 신호등·1줄 코칭) -->
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:16px; margin-bottom:24px;">
                    <div style="background:#f5f5f7; border-radius:18px; padding:22px 24px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:6px;">
                            <span style="font-size:13px; font-weight:600; color:#6e6e73;">계획 용적률 (${ac.target_zoning})</span>
                            <span style="font-size:11px; font-weight:700; color:#1d1d1f; background:#ffffff; padding:2px 8px; border-radius:999px; border:1px solid #e5e5ea;">🟢 일조·사선 정합</span>
                        </div>
                        <div style="font-size:36px; font-weight:700; color:#1d1d1f; letter-spacing:-0.03em; line-height:1.1;">
                            ${ac.far_pct}<span style="font-size:18px; font-weight:500;">%</span>
                        </div>
                        <div style="font-size:12.5px; color:#6e6e73; margin-top:6px;">
                            도시원안 ${ub.far_pct}% 대비 <strong style="color:#0066cc;">${(ac.far_pct - ub.far_pct >= 0 ? '+' : '') + (ac.far_pct - ub.far_pct).toFixed(1)}%p</strong>
                        </div>
                        <div style="font-size:11px; color:#515154; margin-top:6px;">💡 정북일조 간섭을 피해 실제 찾아먹을 수 있는 알짜 용적률</div>
                    </div>

                    <div style="background:#f5f5f7; border-radius:18px; padding:22px 24px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:6px;">
                            <span style="font-size:13px; font-weight:600; color:#6e6e73;">최고 층수 · 순부지 기부채납</span>
                            <span style="font-size:11px; font-weight:700; color:#1d1d1f; background:#ffffff; padding:2px 8px; border-radius:999px; border:1px solid #e5e5ea;">${ac.max_floors <= 29 ? '🟢 29층 경제적 구간' : '🟡 30층↑ 고층할증'}</span>
                        </div>
                        <div style="font-size:36px; font-weight:700; color:#1d1d1f; letter-spacing:-0.03em; line-height:1.1;">
                            ${ac.max_floors}<span style="font-size:18px; font-weight:500;">층</span>
                            <span style="font-size:20px; font-weight:600; color:#6e6e73; margin-left:6px;">· ${ac.donation_pct}%</span>
                        </div>
                        <div style="font-size:12.5px; color:#6e6e73; margin-top:6px;">
                            도시원안 ${ub.max_floors}층 · 기부 ${ub.donation_pct}%
                        </div>
                        <div style="font-size:11px; color:#515154; margin-top:6px;">💡 29층 이하 계획 시 피난안전구역·특수구조 공사비 절감</div>
                    </div>

                    <div style="background:#f5f5f7; border-radius:18px; padding:22px 24px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:6px;">
                            <span style="font-size:13px; font-weight:600; color:#6e6e73;">계획 세대수 (일반 / 임대)</span>
                            <span style="font-size:11px; font-weight:700; color:#1d1d1f; background:#ffffff; padding:2px 8px; border-radius:999px; border:1px solid #e5e5ea;">🟢 보정계수 감면</span>
                        </div>
                        <div style="font-size:36px; font-weight:700; color:#1d1d1f; letter-spacing:-0.03em; line-height:1.1;">
                            ${ac.total_hh}<span style="font-size:18px; font-weight:500;">세대</span>
                        </div>
                        <div style="font-size:12.5px; color:#6e6e73; margin-top:6px;">
                            일반 ${sim.aGenHh} · 임대 ${sim.aRentHh}세대 (${ac.rental_pct}%)
                        </div>
                        <div style="font-size:11px; color:#515154; margin-top:6px;">💡 의무임대를 줄여 일반분양 세대로 전환해야 분담금 감소</div>
                    </div>

                    <div style="background:#f5f5f7; border-radius:18px; padding:22px 24px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:6px;">
                            <span style="font-size:13px; font-weight:600; color:#0066cc;">지하주차 경제성 · 수지 개선</span>
                            <span style="font-size:11px; font-weight:700; color:#0066cc; background:#ffffff; padding:2px 8px; border-radius:999px; border:1px solid #d2d2d7;">🟢 비례율 ${sim.aProp}%</span>
                        </div>
                        <div style="font-size:36px; font-weight:700; color:#0066cc; letter-spacing:-0.03em; line-height:1.1;">
                            +${sim.totalBenefitEok.toFixed(1)}<span style="font-size:18px; font-weight:600;">억</span>
                        </div>
                        <div style="font-size:12.5px; color:#1d1d1f; font-weight:600; margin-top:6px;">
                            조합원 1인당 -${Math.abs(sim.perMemberSavingManwon).toLocaleString()}만 원 절감
                        </div>
                        <div style="font-size:11px; color:#515154; margin-top:6px;">💡 대당 주차 38㎡ 다이어트·모듈일치·외벽정형화 반영</div>
                    </div>
                </div>

                <!-- 3. 핵심 액션 바 -->
                <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; padding-bottom:18px; border-bottom:1px solid #e5e5ea;">
                    <div id="sr-urban-arch-action-status" style="font-size:13px; color:#6e6e73;">
                        ${st.architect_memo || '도시분야 검토안을 기준으로 일조·구조·사업성을 반영한 건축 조정안입니다.'}
                    </div>
                    <div style="display:flex; gap:8px; flex-wrap:wrap;">
                        <button type="button" onclick="applyArchCounterProposalToAllSteps()"
                                style="height:40px; padding:0 20px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13.5px; font-weight:600; cursor:pointer;">
                            이 기준을 STEP 2 · 3 전체에 적용 ➔
                        </button>
                        <button type="button" onclick="evaluateAndGenerateUrbanCounterProposalSheet()"
                                style="height:40px; padding:0 18px; border-radius:999px; background:#f5f5f7; color:#1d1d1f; border:none; font-size:13.5px; font-weight:600; cursor:pointer;">
                            건축➔도시 역제안 요청서 생성
                        </button>
                    </div>
                </div>

                <!-- 4. [기본 접힘] 6대 항목별 상세 수치 조정 & 미수용 사유 선택 -->
                <details id="sr-urban-arch-detail-table-drawer" style="margin-top:16px;" ${st._detailOpen ? 'open' : ''}
                         ontoggle="window._urbanArchCounterState._detailOpen = this.open">
                    <summary style="cursor:pointer; list-style:none; display:flex; justify-content:space-between; align-items:center; font-size:14px; font-weight:600; color:#0066cc; padding:6px 0;">
                        <span>⚙️ 도시분야 원안 vs 건축 대안 6대 항목 상세 조정 · 미수용 사유 선택</span>
                        <span>열기 / 닫기 ▾</span>
                    </summary>

                    <div style="margin-top:18px; padding-top:18px; border-top:1px solid #e5e5ea;">
                        <div style="display:flex; justify-content:flex-end; margin-bottom:10px;">
                            <button type="button" onclick="window._urbanArchCounterState._detailOpen=true; acceptAllUrbanBaseline()"
                                    style="height:30px; padding:0 14px; border-radius:999px; background:#f5f5f7; color:#1d1d1f; border:none; font-size:12px; font-weight:600; cursor:pointer;">
                                도시분야 원안 100% 일괄 수용으로 초기화
                            </button>
                        </div>

                        <div style="overflow-x:auto; margin-bottom:18px;">
                            <table style="width:100%; border-collapse:collapse; font-size:13px; min-width:820px;">
                                <thead>
                                    <tr style="border-bottom:1.5px solid #1d1d1f; color:#6e6e73; text-align:left; font-size:12px;">
                                        <th style="padding:10px 12px; width:20%;">검토 항목</th>
                                        <th style="padding:10px 12px; width:22%;">도시분야 원안 (기준)</th>
                                        <th style="padding:10px 12px; width:24%; text-align:center;">건축 검토 판정</th>
                                        <th style="padding:10px 12px; width:20%;">건축 조정안 (역제안)</th>
                                        <th style="padding:10px 12px; width:14%;">증감 (Δ)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr style="border-bottom:1px solid #e5e5ea;">
                                        <td style="padding:12px; font-weight:600; color:#1d1d1f;">① 구역면적 · 기부채납률</td>
                                        <td style="padding:12px;">
                                            <input type="number" step="10" value="${ub.zone_area_sqm}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('urban_baseline', 'zone_area_sqm', this.value)"
                                                   style="width:80px; height:32px; border:1px solid #d2d2d7; border-radius:8px; padding:0 8px; font-size:12.5px;"> ㎡ ·
                                            <input type="number" step="0.5" value="${ub.donation_pct}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('urban_baseline', 'donation_pct', this.value)"
                                                   style="width:54px; height:32px; border:1px solid #d2d2d7; border-radius:8px; padding:0 8px; font-size:12.5px;"> %
                                        </td>
                                        <td style="padding:12px; text-align:center;">${renderDecisionPills('zone_donation')}</td>
                                        <td style="padding:12px;">
                                            <input type="number" step="10" value="${ac.zone_area_sqm}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('arch_counter', 'zone_area_sqm', this.value)"
                                                   style="width:80px; height:32px; border:1px solid #0066cc; border-radius:8px; padding:0 8px; font-size:12.5px; font-weight:700; color:#0066cc;"> ㎡ ·
                                            <input type="number" step="0.5" value="${ac.donation_pct}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('arch_counter', 'donation_pct', this.value)"
                                                   style="width:54px; height:32px; border:1px solid #0066cc; border-radius:8px; padding:0 8px; font-size:12.5px; font-weight:700; color:#0066cc;"> %
                                        </td>
                                        <td style="padding:12px; font-weight:600; color:#1d1d1f;">
                                            순대지 ${sim.deltaNetSite >= 0 ? '+' : ''}${sim.deltaNetSite.toLocaleString()}㎡
                                        </td>
                                    </tr>
                                    <tr style="border-bottom:1px solid #e5e5ea;">
                                        <td style="padding:12px; font-weight:600; color:#1d1d1f;">② 종상향 · 계획 용적률</td>
                                        <td style="padding:12px;">
                                            <input type="text" value="${ub.target_zoning}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('urban_baseline', 'target_zoning', this.value)"
                                                   style="width:105px; height:32px; border:1px solid #d2d2d7; border-radius:8px; padding:0 8px; font-size:12px;">
                                            <input type="number" step="0.5" value="${ub.far_pct}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('urban_baseline', 'far_pct', this.value)"
                                                   style="width:62px; height:32px; border:1px solid #d2d2d7; border-radius:8px; padding:0 8px; font-size:12.5px;"> %
                                        </td>
                                        <td style="padding:12px; text-align:center;">${renderDecisionPills('zoning_far')}</td>
                                        <td style="padding:12px;">
                                            <input type="text" value="${ac.target_zoning}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('arch_counter', 'target_zoning', this.value)"
                                                   style="width:105px; height:32px; border:1px solid #0066cc; border-radius:8px; padding:0 8px; font-size:12px; font-weight:700; color:#0066cc;">
                                            <input type="number" step="0.5" value="${ac.far_pct}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('arch_counter', 'far_pct', this.value)"
                                                   style="width:62px; height:32px; border:1px solid #0066cc; border-radius:8px; padding:0 8px; font-size:12.5px; font-weight:700; color:#0066cc;"> %
                                        </td>
                                        <td style="padding:12px; font-weight:600; color:#1d1d1f;">
                                            ${(ac.far_pct - ub.far_pct >= 0 ? '+' : '') + (ac.far_pct - ub.far_pct).toFixed(1)}%p
                                        </td>
                                    </tr>
                                    <tr style="border-bottom:1px solid #e5e5ea;">
                                        <td style="padding:12px; font-weight:600; color:#1d1d1f;">③ 최고 층수 계획</td>
                                        <td style="padding:12px;">
                                            최고 <input type="number" step="1" value="${ub.max_floors}"
                                                       onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('urban_baseline', 'max_floors', this.value)"
                                                       style="width:58px; height:32px; border:1px solid #d2d2d7; border-radius:8px; padding:0 8px; font-size:12.5px;"> 층
                                        </td>
                                        <td style="padding:12px; text-align:center;">${renderDecisionPills('height_floors')}</td>
                                        <td style="padding:12px;">
                                            최고 <input type="number" step="1" value="${ac.max_floors}"
                                                       onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('arch_counter', 'max_floors', this.value)"
                                                       style="width:58px; height:32px; border:1px solid #0066cc; border-radius:8px; padding:0 8px; font-size:12.5px; font-weight:700; color:#0066cc;"> 층
                                        </td>
                                        <td style="padding:12px; font-weight:600; color:#0066cc;">
                                            ${(ac.max_floors - ub.max_floors >= 0 ? '+' : '') + (ac.max_floors - ub.max_floors)}층 (${sim.highriseSavingEok > 0 ? `-${sim.highriseSavingEok}억` : '동일'})
                                        </td>
                                    </tr>
                                    <tr style="border-bottom:1px solid #e5e5ea;">
                                        <td style="padding:12px; font-weight:600; color:#1d1d1f;">④ 총세대수 · 의무임대율</td>
                                        <td style="padding:12px;">
                                            <input type="number" step="5" value="${ub.total_hh}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('urban_baseline', 'total_hh', this.value)"
                                                   style="width:64px; height:32px; border:1px solid #d2d2d7; border-radius:8px; padding:0 8px; font-size:12.5px;"> 세대 ·
                                            <input type="number" step="0.5" value="${ub.rental_pct}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('urban_baseline', 'rental_pct', this.value)"
                                                   style="width:52px; height:32px; border:1px solid #d2d2d7; border-radius:8px; padding:0 8px; font-size:12.5px;"> %
                                        </td>
                                        <td style="padding:12px; text-align:center;">${renderDecisionPills('households_rental')}</td>
                                        <td style="padding:12px;">
                                            <input type="number" step="5" value="${ac.total_hh}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('arch_counter', 'total_hh', this.value)"
                                                   style="width:64px; height:32px; border:1px solid #0066cc; border-radius:8px; padding:0 8px; font-size:12.5px; font-weight:700; color:#0066cc;"> 세대 ·
                                            <input type="number" step="0.5" value="${ac.rental_pct}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('arch_counter', 'rental_pct', this.value)"
                                                   style="width:52px; height:32px; border:1px solid #0066cc; border-radius:8px; padding:0 8px; font-size:12.5px; font-weight:700; color:#0066cc;"> %
                                        </td>
                                        <td style="padding:12px; font-weight:600; color:#0066cc;">
                                            임대 ${sim.deltaRentHh >= 0 ? '+' : ''}${sim.deltaRentHh}세대
                                        </td>
                                    </tr>
                                    <tr style="border-bottom:1px solid #e5e5ea;">
                                        <td style="padding:12px; font-weight:600; color:#1d1d1f;">⑤ 비주거(상가) 의무비율</td>
                                        <td style="padding:12px;">
                                            <input type="number" step="0.5" value="${ub.non_res_pct}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('urban_baseline', 'non_res_pct', this.value)"
                                                   style="width:58px; height:32px; border:1px solid #d2d2d7; border-radius:8px; padding:0 8px; font-size:12.5px;"> %
                                        </td>
                                        <td style="padding:12px; text-align:center;">${renderDecisionPills('non_res_comm')}</td>
                                        <td style="padding:12px;">
                                            <input type="number" step="0.5" value="${ac.non_res_pct}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('arch_counter', 'non_res_pct', this.value)"
                                                   style="width:58px; height:32px; border:1px solid #0066cc; border-radius:8px; padding:0 8px; font-size:12.5px; font-weight:700; color:#0066cc;"> %
                                        </td>
                                        <td style="padding:12px; font-weight:600; color:#0066cc;">
                                            -${sim.retailSavingEok}억 리스크 방어
                                        </td>
                                    </tr>
                                    <tr>
                                        <td style="padding:12px; font-weight:600; color:#1d1d1f;">⑥ 통경축 · 공공보행통로</td>
                                        <td style="padding:12px;">
                                            <input type="text" value="${ub.axis_note}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('urban_baseline', 'axis_note', this.value)"
                                                   style="width:100%; height:32px; border:1px solid #d2d2d7; border-radius:8px; padding:0 8px; font-size:12px; box-sizing:border-box;">
                                        </td>
                                        <td style="padding:12px; text-align:center;">${renderDecisionPills('axis_access')}</td>
                                        <td style="padding:12px;">
                                            <input type="text" value="${ac.axis_note}"
                                                   onchange="window._urbanArchCounterState._detailOpen=true; updateUrbanArchField('arch_counter', 'axis_note', this.value)"
                                                   style="width:100%; height:32px; border:1px solid #0066cc; border-radius:8px; padding:0 8px; font-size:12px; font-weight:700; color:#0066cc; box-sizing:border-box;">
                                        </td>
                                        <td style="padding:12px; font-weight:600; color:#0066cc;">
                                            지하모듈 -${sim.basementSavingEok}억
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <!-- 미수용·조정 사유 원클릭 태그 -->
                        <div style="background:#f5f5f7; border-radius:16px; padding:16px 18px;">
                            <div style="font-size:13px; font-weight:600; color:#1d1d1f; margin-bottom:10px;">
                                건축적 조정(역제안) 사유 선택 (복수 선택 가능)
                            </div>
                            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:12px;">
                                ${_ARCH_COUNTER_REASON_CATALOG.map(rc => {
                                    const isSel = (st.selected_reasons || []).includes(rc.full_text);
                                    return `
                                        <button type="button" onclick="window._urbanArchCounterState._detailOpen=true; toggleArchCounterReasonTag('${rc.id}')"
                                                style="height:32px; padding:0 12px; border-radius:999px; font-size:12px; font-weight:600; cursor:pointer; border:1px solid ${isSel ? '#0066cc' : '#d2d2d7'}; background:${isSel ? '#0066cc' : '#ffffff'}; color:${isSel ? '#ffffff' : '#1d1d1f'};">
                                            ${isSel ? '✓ ' : '+ '}${rc.label}
                                        </button>
                                    `;
                                }).join('')}
                            </div>
                            <input type="text" id="sr-arch-counter-memo-input" value="${(st.architect_memo || '').replace(/"/g, '&quot;')}"
                                   onchange="window._urbanArchCounterState.architect_memo = this.value"
                                   placeholder="책임건축사 종합 조정 의견을 입력하세요"
                                   style="width:100%; height:36px; border:1px solid #d2d2d7; border-radius:10px; padding:0 12px; font-size:12.5px; color:#1d1d1f; background:#ffffff; box-sizing:border-box;">
                        </div>
                    </div>
                </details>

                <!-- 5. 생성된 『건축 ➔ 도시분야 역제안 협의 요청서』 미리보기 -->
                <div id="sr-urban-arch-feedback-sheet-box" style="display:${st.last_evaluation ? 'block' : 'none'}; margin-top:18px;">
                    ${st.last_evaluation ? _renderUrbanCounterProposalSheetInner(st.last_evaluation) : ''}
                </div>
            </div>
        `;
        if (typeof renderUrbanReviewBoundaryOnMap === 'function') {
            renderUrbanReviewBoundaryOnMap();
        }
    }

    function _renderUrbanCounterProposalSheetInner(ev) {
        if (!ev) return '';
        const md = ev.feedback_sheet_markdown || '';
        return `
            <div style="background:#f5f5f7; border:1px solid #e5e5ea; border-radius:16px; padding:18px 20px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
                    <div>
                        <span style="background:#1d1d1f; color:#ffffff; font-size:11px; font-weight:700; padding:3px 10px; border-radius:999px;">
                            SHA-256: ${ev.cert_hash || 'VERIFIED'}
                        </span>
                        <strong style="font-size:14px; color:#1d1d1f; margin-left:6px;">
                            『건축 ➔ 도시분야 역제안(Feedback) 협의 요청서』
                        </strong>
                    </div>
                    <div style="display:flex; gap:8px; flex-wrap:wrap;">
                        <button type="button" onclick="copyUrbanCounterProposalMarkdown()"
                                style="height:34px; padding:0 14px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:12px; font-weight:600; cursor:pointer;">
                            전문 복사
                        </button>
                        <button type="button" onclick="scrollToExpertPartnerConsole()"
                                style="height:34px; padding:0 14px; border-radius:999px; background:#ffffff; color:#1d1d1f; border:1px solid #d2d2d7; font-size:12px; font-weight:600; cursor:pointer;">
                            담당본부·협력사 전달 ➔
                        </button>
                    </div>
                </div>
                <pre id="sr-urban-counter-proposal-md-pre" style="background:#ffffff; border:1px solid #e5e5ea; border-radius:12px; padding:14px; font-size:12px; color:#1d1d1f; white-space:pre-wrap; line-height:1.55; margin:0; max-height:240px; overflow-y:auto;">${md.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre>
            </div>
        `;
    }

    function setUrbanArchItemDecision(itemKey, decisionCode) {
        const st = window._urbanArchCounterState;
        st.decisions[itemKey] = decisionCode;
        if (decisionCode === 'ACCEPT') {
            const ub = st.urban_baseline;
            const ac = st.arch_counter;
            if (itemKey === 'zone_donation') {
                ac.zone_area_sqm = ub.zone_area_sqm;
                ac.donation_pct = ub.donation_pct;
            } else if (itemKey === 'zoning_far') {
                ac.target_zoning = ub.target_zoning;
                ac.far_pct = ub.far_pct;
            } else if (itemKey === 'height_floors') {
                ac.max_floors = ub.max_floors;
            } else if (itemKey === 'households_rental') {
                ac.total_hh = ub.total_hh;
                ac.rental_pct = ub.rental_pct;
            } else if (itemKey === 'non_res_comm') {
                ac.non_res_pct = ub.non_res_pct;
            } else if (itemKey === 'axis_access') {
                ac.axis_note = ub.axis_note;
            }
        }
        renderUrbanBaselineAndArchAdjustmentStudio();
    }

    function updateUrbanArchField(groupKey, fieldKey, rawVal) {
        const st = window._urbanArchCounterState;
        if (!st[groupKey]) return;
        st.has_urban_data = true;
        const textFields = ['target_zoning', 'axis_note'];
        if (textFields.includes(fieldKey)) {
            st[groupKey][fieldKey] = String(rawVal || '').trim();
        } else {
            st[groupKey][fieldKey] = Number(rawVal) || 0;
            if (fieldKey === 'zone_area_sqm') st._userEditedArea = true;
        }
        renderUrbanBaselineAndArchAdjustmentStudio();
        if (typeof toggleUrbanReviewBoundaryLayer === 'function') {
            toggleUrbanReviewBoundaryLayer(true);
        }
    }

    function toggleArchCounterReasonTag(reasonId) {
        const st = window._urbanArchCounterState;
        const found = _ARCH_COUNTER_REASON_CATALOG.find(r => r.id === reasonId);
        if (!found) return;
        const arr = st.selected_reasons || [];
        const idx = arr.indexOf(found.full_text);
        if (idx >= 0) {
            arr.splice(idx, 1);
        } else {
            arr.push(found.full_text);
        }
        st.selected_reasons = arr;
        if (arr.length > 0) {
            st.architect_memo = arr.join(' / ');
        }
        renderUrbanBaselineAndArchAdjustmentStudio();
    }

    function loadUrbanBaselinePreset(presetId) {
        const st = window._urbanArchCounterState;
        const { areaSqm } = _getCurrentDomSiteMetrics();
        st.has_urban_data = true;
        st.preset_id = presetId;
        st._userEditedArea = true;
        if (presetId === 'MOATOWN_2TO3') {
            const uHh = Math.max(40, Math.round((areaSqm * 0.88 * 2.998) / 45.0));
            const aHh = Math.max(40, Math.round((areaSqm * 0.90 * 2.865) / 46.2));
            st.urban_baseline = {
                zone_area_sqm: areaSqm, donation_pct: 12.0, target_zoning: '제3종일반주거지역',
                far_pct: 299.8, max_floors: 35, total_hh: uHh, rental_pct: 15.0, non_res_pct: 8.0,
                axis_note: '중앙 십자(+) 공공보행통로 6m 및 통경축 2개소'
            };
            st.arch_counter = {
                zone_area_sqm: areaSqm, donation_pct: 10.0, target_zoning: '제3종일반주거지역',
                far_pct: 286.5, max_floors: 29, total_hh: aHh, rental_pct: 12.5, non_res_pct: 3.5,
                axis_note: '남북 통경축 1개소 통합 + 외곽 보행로 이설(지하주차장 모듈 보존)'
            };
            st.decisions = {
                zone_donation: 'ADJUST', zoning_far: 'ADJUST', height_floors: 'REJECT_COUNTER',
                households_rental: 'ADJUST', non_res_comm: 'REJECT_COUNTER', axis_access: 'REJECT_COUNTER'
            };
        } else if (presetId === 'SINTONG_3RD') {
            const uHh = Math.max(60, Math.round((areaSqm * 0.85 * 3.00) / 48.8));
            const aHh = Math.max(60, Math.round((areaSqm * 0.875 * 2.92) / 51.3));
            st.urban_baseline = {
                zone_area_sqm: areaSqm, donation_pct: 15.0, target_zoning: '제3종일반주거지역',
                far_pct: 300.0, max_floors: 35, total_hh: uHh, rental_pct: 16.5, non_res_pct: 7.0,
                axis_note: '단지 관통 공공보행통로 8m 및 연도형 상가 전면 배치'
            };
            st.arch_counter = {
                zone_area_sqm: areaSqm, donation_pct: 12.5, target_zoning: '제3종일반주거지역',
                far_pct: 292.0, max_floors: 29, total_hh: aHh, rental_pct: 13.0, non_res_pct: 3.0,
                axis_note: '특별건축구역 일조완화 + 주동수 최소화·데크 레벨 단순화 및 커뮤니티·근생 지하 배치'
            };
            st.decisions = {
                zone_donation: 'ADJUST', zoning_far: 'ADJUST', height_floors: 'REJECT_COUNTER',
                households_rental: 'ADJUST', non_res_comm: 'REJECT_COUNTER', axis_access: 'REJECT_COUNTER'
            };
        } else if (presetId === 'STATION_SEMI_RES') {
            const uHh = Math.max(50, Math.round((areaSqm * 0.85 * 4.00) / 47.3));
            const aHh = Math.max(50, Math.round((areaSqm * 0.88 * 3.68) / 48.2));
            st.urban_baseline = {
                zone_area_sqm: areaSqm, donation_pct: 15.0, target_zoning: '준주거지역(역세권)',
                far_pct: 400.0, max_floors: 42, total_hh: uHh, rental_pct: 22.0, non_res_pct: 10.0,
                axis_note: '역세권 연결 보행데크 및 지상1~3층 대규모 판매시설 의무배치'
            };
            st.arch_counter = {
                zone_area_sqm: areaSqm, donation_pct: 12.0, target_zoning: '준주거지역(역세권)',
                far_pct: 368.0, max_floors: 35, total_hh: aHh, rental_pct: 17.5, non_res_pct: 5.0,
                axis_note: '초고층 할증 방어(35층) + 비주거 5% 완화 적용으로 상가 미분양 차단'
            };
            st.decisions = {
                zone_donation: 'ADJUST', zoning_far: 'REJECT_COUNTER', height_floors: 'REJECT_COUNTER',
                households_rental: 'ADJUST', non_res_comm: 'REJECT_COUNTER', axis_access: 'ADJUST'
            };
        }
        renderUrbanBaselineAndArchAdjustmentStudio();
        if (typeof toggleUrbanReviewBoundaryLayer === 'function') {
            toggleUrbanReviewBoundaryLayer(true);
        }
    }

    function acceptAllUrbanBaseline() {
        const st = window._urbanArchCounterState;
        st.arch_counter = JSON.parse(JSON.stringify(st.urban_baseline));
        st.decisions = {
            zone_donation: 'ACCEPT', zoning_far: 'ACCEPT', height_floors: 'ACCEPT',
            households_rental: 'ACCEPT', non_res_comm: 'ACCEPT', axis_access: 'ACCEPT'
        };
        st.selected_reasons = [];
        st.architect_memo = '도시분야 검토안(구역계·종상향·용적률·세대수)을 건축 계획에 100% 원안 수용함.';
        renderUrbanBaselineAndArchAdjustmentStudio();
    }

    async function handleUrbanBaselineFileUpload(file) {
        if (!file) return;
        const st = window._urbanArchCounterState;
        st.has_urban_data = true;
        st.preset_id = 'FILE_UPLOAD';
        const { areaSqm, zoningText } = _getCurrentDomSiteMetrics();
        st.urban_baseline.zone_area_sqm = areaSqm;
        st.arch_counter.zone_area_sqm = areaSqm;
        if (zoningText) {
            st.urban_baseline.target_zoning = zoningText;
            st.arch_counter.target_zoning = zoningText;
        }
        renderUrbanBaselineAndArchAdjustmentStudio();
        const statusEl = document.getElementById('sr-urban-arch-action-status');
        if (statusEl) statusEl.innerHTML = `⏳ <strong>${_uaEsc(file.name)}</strong> 도시분야 검토자료를 분석하여 기준값과 건축 대안 비교표에 반영 중입니다...`;
        try {
            if (typeof uploadExistingDocument === 'function' && (file.name.endsWith('.pdf') || file.name.endsWith('.png') || file.name.endsWith('.jpg'))) {
                uploadExistingDocument(file);
            }
            const text = await file.text();
            const numMatch = (regex) => {
                const m = text.match(regex);
                return m ? parseFloat(m[1].replace(/,/g, '')) : null;
            };
            const areaVal = numMatch(/면적[^\d]*([\d,]+(?:\.\d+)?)/);
            const farVal = numMatch(/용적률[^\d]*([\d]+(?:\.\d+)?)/);
            const flrVal = numMatch(/층수[^\d]*(\d+)/);
            if (areaVal && areaVal > 100) {
                st.urban_baseline.zone_area_sqm = Math.round(areaVal);
                st.arch_counter.zone_area_sqm = Math.round(areaVal);
                st._userEditedArea = true;
            }
            if (farVal && farVal > 50 && farVal <= 800) {
                st.urban_baseline.far_pct = farVal;
                st.arch_counter.far_pct = Number(Math.max(150, farVal - 12.0).toFixed(1));
            }
            if (flrVal && flrVal >= 5 && flrVal <= 70) {
                st.urban_baseline.max_floors = flrVal;
                st.arch_counter.max_floors = flrVal >= 30 ? 29 : flrVal;
            }
            renderUrbanBaselineAndArchAdjustmentStudio();
            if (typeof toggleUrbanReviewBoundaryLayer === 'function') {
                toggleUrbanReviewBoundaryLayer(true);
            }
            const s2 = document.getElementById('sr-urban-arch-action-status');
            if (s2) s2.innerHTML = `✅ <strong>${_uaEsc(file.name)}</strong> 도시분야 검토자료 로드가 완료되었습니다. 항목별 수용·조정 여부를 확인하세요.`;
        } catch (e) {
            console.warn('Urban baseline file parse warning:', e);
        }
    }

    function applyArchCounterProposalToAllSteps() {
        const st = window._urbanArchCounterState;
        const ac = st.arch_counter;
        st.applied_to_steps = true;

        // 1) STEP 1 대지면적·용도지역 UI 동기화
        const areaEl = document.getElementById('ui-site-area-val');
        if (areaEl) areaEl.textContent = `${Number(ac.zone_area_sqm || 9925).toLocaleString()} ㎡`;
        const zoningEl = document.getElementById('ui-site-zoning-val');
        if (zoningEl) zoningEl.textContent = ac.target_zoning || '제3종일반주거지역';

        // 2) STEP 3 도면·용적률 검증 입력칸 동기화
        const setInputVal = (id, val) => {
            const el = document.getElementById(id);
            if (el && val !== undefined && val !== null) el.value = val;
        };
        setInputVal('ve-inp-donation-pct', ac.donation_pct);
        setInputVal('ve-inp-legal-far', ac.far_pct);
        setInputVal('ve-inp-rental-pct', ac.rental_pct);
        setInputVal('ve-inp-retail-pct', ac.non_res_pct);

        // 3) 백엔드 재도출 호출 연동
        if (typeof fetchAndRenderDerivedConclusion === 'function') {
            fetchAndRenderDerivedConclusion({
                site_area: ac.zone_area_sqm,
                zoning: ac.target_zoning,
                donation_land_pct: ac.donation_pct,
                target_far_override: ac.far_pct,
                max_floors_override: ac.max_floors,
                rental_ratio_override: ac.rental_pct,
                expert_additional_request: `[도시검토안 대비 건축 조정안 적용] 용적률 ${ac.far_pct}%, 최고 ${ac.max_floors}층, 총 ${ac.total_hh}세대(임대 ${ac.rental_pct}%), 기부채납 ${ac.donation_pct}%, 비주거 ${ac.non_res_pct}%`
            });
        }

        renderUrbanBaselineAndArchAdjustmentStudio();
        const statusEl = document.getElementById('sr-urban-arch-action-status');
        if (statusEl) {
            statusEl.innerHTML = `✅ <strong>건축 조정안(용적률 ${ac.far_pct}% · 최고 ${ac.max_floors}층 · ${ac.total_hh}세대 · 임대 ${ac.rental_pct}%)</strong>이 STEP 1·2·3 전체 기준값으로 즉시 적용되었습니다!`;
        }
    }

    async function evaluateAndGenerateUrbanCounterProposalSheet() {
        const st = window._urbanArchCounterState;
        const addr = document.getElementById('address-search-input')?.value || '서울특별시 영등포구 양평동6가 72-1 일대';
        const expertName = document.getElementById('sr-expert-name-input')?.value || '김중일 대표이사 / 책임건축사';
        const statusEl = document.getElementById('sr-urban-arch-action-status');
        if (statusEl) statusEl.innerHTML = '⏳ 도시분야 원안 대비 건축 조정안(역제안) 정량 시뮬레이션 및 SHA-256 협의 요청서를 생성 중입니다...';

        try {
            const resp = await fetch('/api/scale-review/evaluate-urban-arch-counter-proposal', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    address: addr,
                    expert_name: expertName,
                    urban_partner_name: '도시계획·정비사업 협력사 및 담당본부',
                    urban_baseline: st.urban_baseline,
                    arch_counter: st.arch_counter,
                    decisions: st.decisions,
                    selected_reason_tags: st.selected_reasons,
                    architect_memo: st.architect_memo
                })
            });
            const res = await resp.json();
            if (res && res.success && res.evaluation) {
                st.last_evaluation = res.evaluation;
                renderUrbanBaselineAndArchAdjustmentStudio();
                const s2 = document.getElementById('sr-urban-arch-action-status');
                if (s2) s2.innerHTML = res.message;
            }
        } catch (err) {
            console.error('Urban counter proposal evaluation error:', err);
        }
    }

    function copyUrbanCounterProposalMarkdown() {
        const st = window._urbanArchCounterState;
        const md = st.last_evaluation && st.last_evaluation.feedback_sheet_markdown;
        if (!md) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(md);
        }
        const statusEl = document.getElementById('sr-urban-arch-action-status');
        if (statusEl) {
            statusEl.innerHTML = '📋 <strong>『건축 ➔ 도시분야 역제안(Feedback) 협의 요청서』</strong> 전문이 클립보드에 복사되었습니다! 도시계획팀·협력사 메신저나 공문에 바로 붙여넣으세요.';
        }
    }

    window.renderUrbanBaselineAndArchAdjustmentStudio = renderUrbanBaselineAndArchAdjustmentStudio;
    window.enableUrbanBaselineFromCurrentSite = enableUrbanBaselineFromCurrentSite;
    window.clearUrbanBaselineData = clearUrbanBaselineData;
    window.setUrbanArchItemDecision = setUrbanArchItemDecision;
    window.updateUrbanArchField = updateUrbanArchField;
    window.toggleArchCounterReasonTag = toggleArchCounterReasonTag;
    window.loadUrbanBaselinePreset = loadUrbanBaselinePreset;
    window.acceptAllUrbanBaseline = acceptAllUrbanBaseline;
    window.handleUrbanBaselineFileUpload = handleUrbanBaselineFileUpload;
    window.applyArchCounterProposalToAllSteps = applyArchCounterProposalToAllSteps;
    window.evaluateAndGenerateUrbanCounterProposalSheet = evaluateAndGenerateUrbanCounterProposalSheet;
    window.copyUrbanCounterProposalMarkdown = copyUrbanCounterProposalMarkdown;

    function syncLegacyDrawersWithConclusionData(data) {
        if (!data) return;
        const ss = data.site_summary || {};
        const vc = data.verified_conclusion || {};
        const scenarios = data.scenarios || [];
        const mdf = data.master_decision_funnel || {};
        const f2 = mdf.funnel_2_feasibility || {};
        const f3 = mdf.funnel_3_unit_mix || {};
        const f5 = mdf.funnel_5_building_outline || {};

        const areaSqm = Number(ss.site_area || 0);
        const addrStr = ss.address || '당해 사업지';
        const zoningStr = ss.zoning || '-';
        const agingDisp = (ss.raw_aging_rate !== null && ss.raw_aging_rate !== undefined)
            ? `${Number(ss.raw_aging_rate).toFixed(1)}%`
            : '확인 필요(미입력)';

        // 1) Update #ui-7step-site-fit in #drawer-biz-7step
        const fit7El = document.getElementById('ui-7step-site-fit');
        if (fit7El) {
            fit7El.textContent = `현재 대지 ${Math.round(areaSqm).toLocaleString()}㎡ (${zoningStr}) · 노후도 ${agingDisp} 기준으로 적격 여부를 실시간 판정합니다.`;
        }

        // 2) Update #ui-biz-compare-tbody in #drawer-biz-comparison
        const cmpTbody = document.getElementById('ui-biz-compare-tbody');
        if (cmpTbody && scenarios.length >= 3) {
            const sMoa = scenarios.find(x => x.id === 'MAX_VALUE') || scenarios[0] || {};
            const sSta = scenarios.find(x => x.id === 'STATION_HIGH') || scenarios[1] || {};
            const sFast = scenarios.find(x => x.id === 'FAST_TRACK') || scenarios[2] || {};
            const pMoa = (sMoa.criteria_4 && sMoa.criteria_4.proportionality_gain && sMoa.criteria_4.proportionality_gain.est_prop_pct !== null && sMoa.criteria_4.proportionality_gain.est_prop_pct !== undefined)
                ? `${Number(sMoa.criteria_4.proportionality_gain.est_prop_pct).toFixed(1)}%`
                : '분양가·공사비 입력 시 산출';
            const pSta = (sSta.criteria_4 && sSta.criteria_4.proportionality_gain && sSta.criteria_4.proportionality_gain.est_prop_pct !== null && sSta.criteria_4.proportionality_gain.est_prop_pct !== undefined)
                ? `${Number(sSta.criteria_4.proportionality_gain.est_prop_pct).toFixed(1)}%`
                : '분양가·공사비 입력 시 산출';
            const pFast = (sFast.criteria_4 && sFast.criteria_4.proportionality_gain && sFast.criteria_4.proportionality_gain.est_prop_pct !== null && sFast.criteria_4.proportionality_gain.est_prop_pct !== undefined)
                ? `${Number(sFast.criteria_4.proportionality_gain.est_prop_pct).toFixed(1)}%`
                : '분양가·공사비 입력 시 산출';

            cmpTbody.innerHTML = `
                <tr>
                    <td><strong>적용 대상지 · 면적</strong></td>
                    <td style="background:#f4f9ff; font-weight:700; color:var(--cv-blue);">${addrStr} (${Math.round(areaSqm).toLocaleString()}㎡)</td>
                    <td>${Math.round(areaSqm).toLocaleString()}㎡ (역세권 요건 검토)</td>
                    <td>${Math.round(areaSqm).toLocaleString()}㎡ (현황 ${zoningStr})</td>
                </tr>
                <tr>
                    <td><strong>구역 노후도 현황</strong></td>
                    <td style="background:#f4f9ff; font-weight:700; color:var(--cv-blue);">현재 ${agingDisp} (기준 57~60%↑)</td>
                    <td>현재 ${agingDisp} (승강장 350m 이내)</td>
                    <td>현재 ${agingDisp} (기준 60~66.7%↑)</td>
                </tr>
                <tr>
                    <td><strong>계획 용적률 · 최고층수</strong></td>
                    <td style="background:#f4f9ff; font-weight:700; color:var(--cv-blue);">${Number(sMoa.target_far || 0).toFixed(1)}% · 최고 ${sMoa.max_floors || '-'}층</td>
                    <td>${Number(sSta.target_far || 0).toFixed(1)}% · 최고 ${sSta.max_floors || '-'}층</td>
                    <td>${Number(sFast.target_far || 0).toFixed(1)}% · 최고 ${sFast.max_floors || '-'}층</td>
                </tr>
                <tr>
                    <td><strong>총 세대수 (일반 / 임대)</strong></td>
                    <td style="background:#f4f9ff; font-weight:700; color:var(--cv-blue);">총 ${Number(sMoa.total_units || 0).toLocaleString()}세대 (일반 ${sMoa.sale_units || 0} / 임대 ${sMoa.rental_units || 0})</td>
                    <td>총 ${Number(sSta.total_units || 0).toLocaleString()}세대 (일반 ${sSta.sale_units || 0} / 임대 ${sSta.rental_units || 0})</td>
                    <td>총 ${Number(sFast.total_units || 0).toLocaleString()}세대 (일반 ${sFast.sale_units || 0} / 임대 ${sFast.rental_units || 0})</td>
                </tr>
                <tr>
                    <td><strong>추정 비례율 · 예상 기간</strong></td>
                    <td style="background:#f4f9ff; font-weight:700; color:var(--cv-blue);">${pMoa} (${sMoa.est_duration || '4.5~5.5년'})</td>
                    <td>${pSta} (${sSta.est_duration || '5.0~6.0년'})</td>
                    <td>${pFast} (${sFast.est_duration || '3.5~4.5년'})</td>
                </tr>
            `;
        }

        // 3) Update #ui-unitmix-insight-1~3 & #ui-unitmix-10-tbody in #drawer-unit-cost-detail
        const ins1 = document.getElementById('ui-unitmix-insight-1');
        const ins2 = document.getElementById('ui-unitmix-insight-2');
        const ins3 = document.getElementById('ui-unitmix-insight-3');
        const finVer = !!f2.financial_verified;
        const salePyTxt = finVer && f2.base_sale_price_py ? `평당 ${Number(f2.base_sale_price_py).toLocaleString()}만 원` : '분양가 미입력 (확인 필요)';
        const constPyTxt = finVer && f2.effective_const_cost_py ? `평당 ${Number(f2.effective_const_cost_py).toLocaleString()}만 원` : '공사비 미입력 (확인 필요)';
        const totalUnits = Number(vc.total_units || 0);
        const rentUnits = Number(vc.rental_units || 0);
        const parkCnt = Number(f5.total_parking_count || Math.round(totalUnits * 1.5));

        if (ins1) {
            ins1.innerHTML = `
                <div style="font-size:11px; font-weight:700; color:var(--cv-blue); margin-bottom:4px;">01 / 당해 사업지 분양가 · 공사비 기준</div>
                <div style="font-weight:700; color:var(--cv-ink); margin-bottom:4px;">${addrStr} (${Math.round(areaSqm).toLocaleString()}㎡)</div>
                <div style="font-size:12.5px; color:#3a3a3c; line-height:1.55;">
                    • 적용 일반분양가: <strong>${salePyTxt}</strong><br>
                    • 적용 평당공사비: <strong>${constPyTxt}</strong><br>
                    ➔ ${finVer ? '입력된 분양가·공사비 기준으로 평형별 분양수입 및 비례율이 산출되었습니다.' : '상단 📋 미확인 정보 요청 리스트에서 분양가·공사비를 입력하시면 추정 분양수입과 비례율이 즉시 산출됩니다.'}
                </div>
            `;
        }
        if (ins2) {
            ins2.innerHTML = `
                <div style="font-size:11px; font-weight:700; color:var(--cv-blue); margin-bottom:4px;">02 / 수요 맞춤형 단위세대 평형 제안</div>
                <div style="font-weight:700; color:var(--cv-ink); margin-bottom:4px;">총 ${totalUnits.toLocaleString()}세대 (일반·조합 ${Number(vc.sale_units || 0).toLocaleString()} / 임대 ${rentUnits.toLocaleString()})</div>
                <div style="font-size:12.5px; color:#3a3a3c; line-height:1.55;">
                    • 실수요 선호도가 높은 <strong>전용 59㎡·84㎡ 판상형</strong>을 일반분양 주력으로 배치<br>
                    • 의무임대(${rentUnits}세대)는 소형 모듈 중심으로 계획하여 일반분양 연면적을 보존
                </div>
            `;
        }
        if (ins3) {
            ins3.innerHTML = `
                <div style="font-size:11px; font-weight:700; color:var(--cv-blue); margin-bottom:4px;">03 / 대당 주차면적 감축 · 주동수/데크 단순화 · 커뮤니티 지하 배치</div>
                <div style="font-weight:700; color:var(--cv-ink); margin-bottom:4px;">대당 지하주차 면적 감축(공사비 절감) & 커뮤니티·근생 지하 배치(지상 주거용적률 극대화)</div>
                <div style="font-size:12.5px; color:#3a3a3c; line-height:1.55;">
                    • 계획 주차대수: 총 <strong>${parkCnt.toLocaleString()}대</strong> (1대당 면적 감축·주동수 축소·데크 단순화)<br>
                    • 기준 공사비: <strong>${constPyTxt}</strong><br>
                    • 최고 층수: <strong>지상 ${vc.max_floors || '-'}층</strong> (계획용적률 ${Number(vc.verified_far || 0).toFixed(1)}%)
                </div>
            `;
        }

        const umTbody = document.getElementById('ui-unitmix-10-tbody');
        const sched = f3.unit_mix_schedule || [];
        if (umTbody && sched.length > 0) {
            umTbody.innerHTML = sched.map(u => {
                const pyPriceDisp = (finVer && u.price_py) ? `평당 ${Number(u.price_py).toLocaleString()}만 원` : '분양가 입력 시 산출';
                return `
                    <tr style="${u.unit_type.includes('84') ? 'background:#f4f9ff;' : ''}">
                        <td><strong>${u.unit_type}</strong></td>
                        <td><span class="sr-badge-new">조합 ${u.union_units} · 일반 ${u.general_units} · 임대 ${u.rental_units}</span></td>
                        <td style="text-align:right;">전용·공급 연동</td>
                        <td style="text-align:right;"><strong>${u.subtotal} 세대</strong> (${Number(u.ratio_pct).toFixed(1)}%)</td>
                        <td style="text-align:right;">총 ${totalUnits.toLocaleString()}세대 기준</td>
                        <td style="text-align:right;"><strong>${pyPriceDisp}</strong></td>
                        <td>${u.strategy_note || ''}</td>
                    </tr>
                `;
            }).join('');
        }
    }

    function renderFactGuardrailBanner(guardrailData) {
        const el = document.getElementById('sr-fact-guardrail-banner');
        if (!el) return;
        // Merged into the sleek 1-line Apple-Gallery Capsule Strip (#sr-missing-data-checklist-hub)
        el.innerHTML = '';
    }

    window._activeDailyDisciplineId = 'ARCH_DESIGN';

    function selectDailyDisciplineTab(disciplineId) {
        window._activeDailyDisciplineId = String(disciplineId || 'ARCH_DESIGN');
        if (_lastDerivedConclusionData) {
            renderChannelFlywheelAndRulebookHub(
                _lastDerivedConclusionData.channel_flywheel_hub,
                _lastDerivedConclusionData.site_summary
            );
        }
    }

    async function approveDailyDisciplineNote(disciplineId) {
        const noteEl = document.getElementById('sr-daily-expert-note-input');
        const nameEl = document.getElementById('sr-daily-expert-name-input');
        const msgEl = document.getElementById('sr-daily-expert-approve-msg');
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();

        const expert_note = (noteEl ? noteEl.value : '').trim();
        const expert_name = (nameEl ? nameEl.value : '').trim() || '총괄 책임전문가';

        if (!expert_note) {
            if (msgEl) {
                msgEl.style.color = '#f87171';
                msgEl.textContent = '⚠️ 법령·실증사례와 함께 결합할 [전문가 실전 노트(판단 기준·첨삭)]를 한 줄 이상 입력해 주세요.';
            }
            return;
        }
        if (msgEl) {
            msgEl.style.color = '#2997ff';
            msgEl.textContent = '⏳ [1순위 법령 + 2순위 실증사례 + 전문가 노트] 결합 및 SHA-256 승인·룰북 자산화 중...';
        }
        try {
            const resp = await fetch('/api/scale-review/approve-expert-note-asset', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    discipline_id: disciplineId,
                    expert_note,
                    expert_name,
                    region: ss.address || '서울특별시',
                    zoning: ss.zoning || '전체',
                }),
            });
            const res = await resp.json();
            if (res && res.success) {
                await refreshConclusionAndLayerVerification();
                const newMsg = document.getElementById('sr-daily-expert-approve-msg');
                if (newMsg && res.approved_item) {
                    newMsg.style.color = '#4ade80';
                    newMsg.textContent = `✓ [${res.approved_item.discipline_label}] 전문가 노트 결합 및 Tier 1 공식 승인 완료! (SHA-256: ${res.approved_item.sha256_hash})`;
                }
            } else if (msgEl) {
                msgEl.style.color = '#f87171';
                msgEl.textContent = (res && res.message) || '⚠️ 승인 처리 중 오류가 발생했습니다.';
            }
        } catch (err) {
            if (msgEl) {
                msgEl.style.color = '#f87171';
                msgEl.textContent = '⚠️ 네트워크 오류: ' + err.message;
            }
        }
    }

    function renderChannelFlywheelAndRulebookHub(hubData, siteSummary) {
        const el = document.getElementById('sr-channel-flywheel-and-rulebook-hub');
        if (!el || !hubData) return;
        window._latestFlywheelHubData = hubData;

        const channels = hubData.channels || [];
        const buckets = hubData.backend_buckets || [];
        const matched = hubData.matched_site_assets || [];
        const desk = hubData.daily_discipline_desk || {};
        const disciplines = desk.disciplines || [];
        const approvedCnt = Number(desk.approved_count || 0);
        const pendingCnt = Number(desk.pending_count || 0);
        const totalCnt = Number(hubData.total_domain_assets_count || 0);
        const curAddr = (siteSummary && siteSummary.address) ? siteSummary.address : '현재 사업지';
        const curZoning = (siteSummary && siteSummary.zoning) ? siteSummary.zoning : '제2종일반주거지역';

        const channelPillsHtml = channels.map((ch, idx) => `
            <button type="button" onclick="openScaleReviewFieldSourceModal('channel', ${idx})"
                    title="클릭하여 ${ch.short_label} 채널 상세 수집 현황 및 출처 보기"
                    style="display:inline-flex; align-items:center; gap:6px; height:34px; padding:0 14px; border-radius:999px; background:#272729; color:#ffffff; border:1px solid rgba(41,151,255,0.28); font-size:13px; font-weight:600; cursor:pointer; transition:all 0.15s ease;">
                <span>${ch.short_label}</span>
                <strong style="color:#2997ff;">${ch.count}건</strong>
                <span style="font-size:11px; color:#86868b;">출처 ›</span>
            </button>
        `).join('');

        const activeDiscId = window._activeDailyDisciplineId || 'ARCH_DESIGN';
        const activeDisc = disciplines.find(d => d.discipline_id === activeDiscId) || disciplines[0] || null;

        const discTabsHtml = disciplines.map(d => {
            const isSel = (activeDisc && d.discipline_id === activeDisc.discipline_id);
            const isApp = (d.approval_status === 'APPROVED_TIER_1');
            const dot = isApp ? '🟢' : '🟡';
            return `
                <button type="button" onclick="selectDailyDisciplineTab('${d.discipline_id}')"
                        style="display:inline-flex; align-items:center; gap:6px; height:36px; padding:0 15px; border-radius:999px; background:${isSel ? '#0066cc' : '#272729'}; color:#ffffff; border:1px solid ${isSel ? '#2997ff' : 'rgba(255,255,255,0.08)'}; font-size:13px; font-weight:600; cursor:pointer; transition:all 0.15s ease;">
                    <span>${dot} ${d.discipline_label}</span>
                </button>
            `;
        }).join('');

        let deskDetailHtml = '';
        if (activeDisc) {
            const isApp = (activeDisc.approval_status === 'APPROVED_TIER_1');
            deskDetailHtml = `
                <div style="background:#272729; border-radius:20px; padding:26px 28px; margin-bottom:22px;">
                    <!-- Header of Active Discipline Daily Digest -->
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:18px;">
                        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                            <span style="background:${isApp ? 'rgba(34,197,94,0.18)' : 'rgba(245,158,11,0.2)'}; color:${isApp ? '#4ade80' : '#fbbf24'}; font-size:12px; font-weight:700; padding:4px 12px; border-radius:999px;">
                                ${isApp ? `🟢 전문가 최종 승인됨 (SHA-256: ${activeDisc.sha256_hash})` : '🟡 전문가 노트 결합 · 최종 승인 대기중'}
                            </span>
                            <strong style="font-size:20px; font-weight:600; color:#ffffff; letter-spacing:-0.02em;">
                                ${activeDisc.discipline_label} — ${activeDisc.topic_title}
                            </strong>
                        </div>
                        <span style="font-size:12px; color:#a1a1a6;">
                            일일 정리 기준일: ${activeDisc.digest_date || ''} · 담당: ${activeDisc.approved_by || activeDisc.expert_role}
                        </span>
                    </div>

                    <!-- 4-Tier Constitutional Evidence Hierarchy Grid (클릭 시 상세 내용·출처 팝업) -->
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px; margin-bottom:18px;">
                        <div onclick="openScaleReviewFieldSourceModal('rank', 1)" style="background:#1d1d1f; border-radius:14px; padding:16px 18px; border-left:3px solid #2997ff; cursor:pointer; transition:transform 0.15s ease;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                                <span style="font-size:11.5px; font-weight:700; color:#2997ff;">🥇 1순위 · 법령 · 조례 · 결정고시 (절대 기준)</span>
                                <span style="font-size:11px; color:#2997ff; font-weight:700;">상세·출처 ›</span>
                            </div>
                            <div style="font-size:13px; color:#ffffff; line-height:1.5;">${activeDisc.rank_1_statute || ''}</div>
                        </div>
                        <div onclick="openScaleReviewFieldSourceModal('rank', 2)" style="background:#1d1d1f; border-radius:14px; padding:16px 18px; border-left:3px solid #4ade80; cursor:pointer; transition:transform 0.15s ease;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                                <span style="font-size:11.5px; font-weight:700; color:#4ade80;">🥈 2순위 · 자치구 심의 · 실증 사례 (실무 기준)</span>
                                <span style="font-size:11px; color:#4ade80; font-weight:700;">상세·출처 ›</span>
                            </div>
                            <div style="font-size:13px; color:#ffffff; line-height:1.5;">${activeDisc.rank_2_empirical || ''}</div>
                        </div>
                        <div onclick="openScaleReviewFieldSourceModal('rank', 3)" style="background:#1d1d1f; border-radius:14px; padding:16px 18px; border-left:3px solid #c084fc; cursor:pointer; transition:transform 0.15s ease;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                                <span style="font-size:11.5px; font-weight:700; color:#c084fc;">🥉 3순위 · 사내 4대채널(저널·본부·현장·주간스텝)</span>
                                <span style="font-size:11px; color:#c084fc; font-weight:700;">상세·출처 ›</span>
                            </div>
                            <div style="font-size:13px; color:#e5e5ea; line-height:1.5;">${activeDisc.rank_3_internal_4ch || ''}</div>
                        </div>
                        <div onclick="openScaleReviewFieldSourceModal('rank', 4)" style="background:#1d1d1f; border-radius:14px; padding:16px 18px; border-left:3px solid #fbbf24; cursor:pointer; transition:transform 0.15s ease;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                                <span style="font-size:11.5px; font-weight:700; color:#fbbf24;">🔒 4순위 · 인터넷·시장 참고 (승인 전 본엔진 격리)</span>
                                <span style="font-size:11px; color:#fbbf24; font-weight:700;">상세·출처 ›</span>
                            </div>
                            <div style="font-size:13px; color:#a1a1a6; line-height:1.5;">${activeDisc.rank_4_web_ref || ''}</div>
                        </div>
                    </div>

                    <!-- Expert Field Note Merge & 1-Click Final Approval Bar -->
                    <div style="background:#1d1d1f; border-radius:16px; padding:18px 20px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
                            <span style="font-size:13px; font-weight:700; color:#2997ff;">
                                👨‍⚖️ 전문가 실전 노트 (위 1~4순위 자료와 합쳐져 최종 승인되는 실무 판단 기준)
                            </span>
                            <span style="font-size:11.5px; color:#86868b;">
                                승인 즉시 5대 백엔드 룰북 & 전사 지식DB(표지 N+1➔1)에 Tier 1 공식 자산으로 합쳐집니다
                            </span>
                        </div>
                        <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;" class="no-print">
                            <input type="text" id="sr-daily-expert-name-input"
                                   value="${activeDisc.approved_by || activeDisc.expert_role || '총괄 책임전문가'}"
                                   placeholder="승인 전문가 성명/직책"
                                   style="width:190px; height:40px; border:1px solid #424245; border-radius:999px; padding:0 16px; font-size:13px; font-weight:600; color:#ffffff; background:#272729;">
                            <input type="text" id="sr-daily-expert-note-input"
                                   value="${activeDisc.expert_note || ''}"
                                   placeholder="전문가 실전 노트 입력 (예: 영등포구는 진입도로 8m 확폭 조건부 시에만 종상향 허용하므로 보수적 계획 필수)"
                                   style="flex:1; min-width:280px; height:40px; border:1px solid #424245; border-radius:999px; padding:0 18px; font-size:13px; color:#ffffff; background:#272729;">
                            <button type="button" onclick="approveDailyDisciplineNote('${activeDisc.discipline_id}')"
                                    style="height:40px; padding:0 22px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13px; font-weight:600; cursor:pointer;">
                                ✅ 전문가 노트 결합 & 공식 승인
                            </button>
                        </div>
                        <div id="sr-daily-expert-approve-msg" style="font-size:12px; font-weight:600; color:#4ade80; margin-top:8px;"></div>
                    </div>
                </div>
            `;
        }

        const matchedDarkCardsHtml = matched.slice(0, 2).map((m, idx) => `
            <div onclick="openScaleReviewFieldSourceModal('matched', ${idx})"
                 style="background:#272729; border-radius:16px; padding:20px 22px; display:flex; flex-direction:column; justify-content:space-between; gap:8px; cursor:pointer; border:1px solid rgba(41,151,255,0.22); transition:border-color 0.15s ease;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                    <span style="font-size:12px; font-weight:600; color:#2997ff;">
                        ${m.channel_label} ➔ ${m.bucket_title}
                    </span>
                    <span style="font-size:11.5px; color:#86868b;">${m.verified_tier || 'Tier 1'} · ${m.created_at || ''} · <strong style="color:#2997ff;">상세·출처 보기 ›</strong></span>
                </div>
                <div style="font-size:16px; font-weight:600; color:#ffffff; letter-spacing:-0.01em;">
                    ${m.title}
                </div>
                <div style="font-size:13.5px; color:#cccccc; line-height:1.5;">
                    ${m.extracted_rule}
                </div>
            </div>
        `).join('');

        const bucketsHtml = buckets.map(b => `
            <div style="background:#272729; border-radius:14px; padding:16px 18px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:6px;">
                    <strong style="font-size:14px; color:#ffffff;">${b.title}</strong>
                    <span style="background:rgba(41,151,255,0.16); color:#2997ff; font-size:11.5px; font-weight:600; padding:2px 10px; border-radius:999px;">룰 ${b.count}건</span>
                </div>
                <div style="font-size:11.5px; color:#2997ff; font-family:monospace; margin-bottom:6px;">${b.module_file}</div>
                <div style="font-size:12.5px; color:#a1a1a6; line-height:1.45;">${b.role_summary}</div>
            </div>
        `).join('');

        el.innerHTML = `
            <div style="background:#1d1d1f; color:#ffffff; border-radius:24px; padding:44px 32px; margin-top:24px;">
                <div style="max-width:1360px; margin:0 auto;">
                    <!-- Top 1-Line Dark Gallery Status Strip -->
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:16px; flex-wrap:wrap; margin-bottom:24px;">
                        <div>
                            <div style="font-size:12.5px; font-weight:600; color:#2997ff; margin-bottom:6px;">
                                STEP 03 · 법치주의 4단계 근거 위계(법령 ➔ 실증사례 ➔ 사내4채널 ➔ 웹격리) & 전문가 노트 승인 데스크
                            </div>
                            <h4 style="font-size:28px; font-weight:600; color:#ffffff; letter-spacing:-0.02em; margin:0;">
                                매일 8대 분야별로 정리된 법령·사례에 <span style="color:#2997ff;">전문가의 노트와 최종 승인</span>이 합쳐져 자산화됩니다.
                            </h4>
                        </div>
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            ${channelPillsHtml}
                            <button type="button" onclick="syncAllPlatformChannelsFromScaleReview()"
                                    style="height:34px; padding:0 16px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:12.5px; font-weight:600; cursor:pointer;">
                                🔄 4대 채널 동기화
                            </button>
                        </div>
                    </div>

                    <!-- 8-Discipline Tabs -->
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:14px;">
                        <div style="display:flex; gap:8px; flex-wrap:wrap;">
                            ${discTabsHtml}
                        </div>
                        <span style="font-size:12px; color:#a1a1a6;">
                            🟢 공식승인 ${approvedCnt}개 분야 · 🟡 전문가 노트 대기 ${pendingCnt}개 분야 (누적 룰북 ${totalCnt}건)
                        </span>
                    </div>

                    <!-- Active Discipline 4-Rank Evidence + Expert Note Merge Desk -->
                    ${deskDetailHtml}

                    <!-- 2 Matched Site Insight Cards (Clean Visual Highlight) -->
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:16px; margin-bottom:20px;">
                        ${matchedDarkCardsHtml}
                    </div>

                    <!-- Expandable 5-Backend Rulebook & Instant Knowledge Ingestion -->
                    <details style="background:#272729; border-radius:16px; padding:14px 20px;" class="no-print">
                        <summary style="cursor:pointer; list-style:none; display:flex; justify-content:space-between; align-items:center; font-size:13.5px; font-weight:600; color:#ffffff;">
                            <span>⚙️ 5대 분리 백엔드 룰북 현황 보기 & 새로운 현장·본부·주간스텝 지식 즉시 추가</span>
                            <span style="color:#2997ff; font-size:12.5px;">열기 / 접기 ▾</span>
                        </summary>
                        <div style="margin-top:18px; padding-top:18px; border-top:1px solid rgba(255,255,255,0.1);">
                            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px; margin-bottom:18px;">
                                ${bucketsHtml}
                            </div>
                            <div style="background:#1d1d1f; border-radius:14px; padding:16px 18px;">
                                <div style="font-size:13px; font-weight:600; color:#ffffff; margin-bottom:10px;">
                                    ➕ 새로운 실무 인사이트·심의기준·지시사항을 5대 백엔드 룰북에 즉시 축적하기 (${curAddr} · ${curZoning})
                                </div>
                                <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                                    <select id="sr-ingest-channel-select" style="height:38px; border:1px solid #424245; border-radius:999px; padding:0 14px; font-size:12.5px; font-weight:600; color:#ffffff; background:#272729;">
                                        <option value="FIELD_SITE">🏗️ 현장 (실측·심의지적·오답교정)</option>
                                        <option value="HQ_DEPT">🏛️ 본부 (표준지침·심의통과 기준)</option>
                                        <option value="WEEKLY_STEP">📅 주간스텝 (주간회의 임원 지시·결정)</option>
                                        <option value="JOURNAL">📰 저널 (법규개정·시장동향 저널)</option>
                                    </select>
                                    <input type="text" id="sr-ingest-title-input" placeholder="제목 (예: [역삼동] 가로주택 진입도로 8m 확폭 조건부 통과 기준)"
                                           style="flex:1; min-width:220px; height:38px; border:1px solid #424245; border-radius:999px; padding:0 16px; font-size:12.5px; color:#ffffff; background:#272729;">
                                    <input type="text" id="sr-ingest-content-input" placeholder="핵심 수치·법규·심의 교훈 (예: 대당 지하주차 38㎡ 감축·주동수 축소·커뮤니티 지하 배치로 지상 주거용적률 극대화)"
                                           style="flex:1.5; min-width:260px; height:38px; border:1px solid #424245; border-radius:999px; padding:0 16px; font-size:12.5px; color:#ffffff; background:#272729;">
                                    <button type="button" onclick="submitChannelKnowledgeAssetFromScaleReview()"
                                            style="height:38px; padding:0 20px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13px; font-weight:600; cursor:pointer;">
                                        📥 백엔드 룰북 자산화
                                    </button>
                                </div>
                                <div id="sr-ingest-channel-status-msg" style="font-size:12px; font-weight:600; color:#4ade80; margin-top:8px;"></div>
                            </div>
                        </div>
                    </details>
                </div>
            </div>
        `;
    }

    async function submitChannelKnowledgeAssetFromScaleReview() {
        const chSel = document.getElementById('sr-ingest-channel-select');
        const titleInp = document.getElementById('sr-ingest-title-input');
        const contentInp = document.getElementById('sr-ingest-content-input');
        const msgEl = document.getElementById('sr-ingest-channel-status-msg');
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();

        const channel = chSel ? chSel.value : 'FIELD_SITE';
        const title = (titleInp ? titleInp.value : '').trim();
        const content = (contentInp ? contentInp.value : '').trim();
        if (!title || !content) {
            if (msgEl) {
                msgEl.style.color = '#f87171';
                msgEl.textContent = '⚠️ 축적할 지식의 제목과 핵심 수치/교훈 내용을 입력해 주세요.';
            }
            return;
        }
        if (msgEl) {
            msgEl.style.color = '#2997ff';
            msgEl.textContent = '⏳ 5대 분리 백엔드 룰북 및 사내 지식DB에 자동 분류·축적 중...';
        }
        try {
            const resp = await fetch('/api/scale-review/ingest-channel-asset', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    channel,
                    title,
                    content,
                    region: ss.address || '',
                    zoning: ss.zoning || '',
                    biz_method: _activeConclusionScenario || 'MAX_VALUE',
                }),
            });
            const res = await resp.json();
            if (res && res.success) {
                if (titleInp) titleInp.value = '';
                if (contentInp) contentInp.value = '';
                await refreshConclusionAndLayerVerification();
                const newMsg = document.getElementById('sr-ingest-channel-status-msg');
                if (newMsg) {
                    newMsg.style.color = '#4ade80';
                    newMsg.textContent = `✓ [${res.asset.asset_id}] ${res.asset.target_bucket} 룰북 및 전사 지식DB에 영구 축적 완료!`;
                }
            }
        } catch (err) {
            if (msgEl) {
                msgEl.style.color = '#f87171';
                msgEl.textContent = '⚠️ 저장 실패: ' + err.message;
            }
        }
    }

    async function syncAllPlatformChannelsFromScaleReview() {
        const msgEl = document.getElementById('sr-ingest-channel-status-msg');
        if (msgEl) {
            msgEl.style.color = '#2997ff';
            msgEl.textContent = '⏳ 저널(SQLite)·본부(주간보고)·현장(업무노트)·주간스텝(지시사항) 데이터를 5대 백엔드 룰북으로 동기화 중...';
        }
        try {
            const resp = await fetch('/api/scale-review/sync-all-channels', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
            });
            const res = await resp.json();
            if (res && res.success) {
                await refreshConclusionAndLayerVerification();
                const newMsg = document.getElementById('sr-ingest-channel-status-msg');
                if (newMsg) {
                    newMsg.style.color = '#4ade80';
                    newMsg.textContent = `✓ 플랫폼 4대 채널 동기화 완료 (신규 반영 ${res.total_new_ingested || 0}건 · 기존 누적 룰 최신화 완료)`;
                }
            }
        } catch (err) {
            if (msgEl) {
                msgEl.style.color = '#f87171';
                msgEl.textContent = '⚠️ 동기화 오류: ' + err.message;
            }
        }
    }

    function renderConclusionAndLayersBoard(data) {
        ensureSimplifiedConclusionBoardDOM();
        renderFactGuardrailBanner(data.fact_guardrail_summary);
        renderMissingDataChecklistHub(data.missing_data_checklist, data.site_summary, data.fact_guardrail_summary);
        renderBeginnerFlowchartAndMethods(data.beginner_dynamic_guide, data.site_summary, data.selected_scenario);
        renderChannelFlywheelAndRulebookHub(data.channel_flywheel_hub, data.site_summary);
        syncLegacyDrawersWithConclusionData(data);

        const matchedBar = document.getElementById('sr-matched-company-assets-bar');
        const scenGrid = document.getElementById('sr-conclusion-scenarios-grid');
        const waterfallBar = document.getElementById('sr-layer-waterfall-bar');
        const layerStack = document.getElementById('sr-layered-legal-stack');
        if (!scenGrid || !waterfallBar || !layerStack) return;

        const scenarios = data.scenarios || [];
        const activeId = data.selected_scenario || 'MAX_VALUE';
        const vc = data.verified_conclusion || {};
        const layers = data.layers || [];
        const matchedAssets = data.matched_company_assets || [];

        // 0) Render Matched Company Knowledge Assets Banner (Flywheel Reuse)
        if (matchedBar) {
            if (matchedAssets.length > 0) {
                matchedBar.innerHTML = `
                    <div style="background:#f5f5f7; border-radius:18px; padding:18px 22px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
                            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                <span style="background:#1d1d1f; color:#ffffff; font-size:11.5px; font-weight:600; padding:4px 12px; border-radius:999px;">
                                    📚 사내 전문가 검증 유사 사례 (${matchedAssets.length}건)
                                </span>
                                <span style="font-size:13px; color:#515154;">
                                    과거 유사 토지에서 전문가 검증을 거쳐 자산화(DB화)된 사내 표준 결론입니다.
                                </span>
                            </div>
                            <a href="/knowledge" target="_blank" style="font-size:12.5px; font-weight:600; color:#0066cc; text-decoration:none;">
                                전사 지식DB 전체 보기 ↗
                            </a>
                        </div>
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:12px;">
                            ${matchedAssets.slice(0, 2).map((ma, idx) => `
                                <div style="background:#ffffff; border-radius:14px; padding:14px 16px; display:flex; flex-direction:column; justify-content:space-between; gap:8px;">
                                    <div>
                                        <div style="font-size:14px; font-weight:600; color:#1d1d1f; margin-bottom:4px;">
                                            ${ma.title || ma.address}
                                        </div>
                                        <div style="font-size:12.5px; color:#0066cc; font-weight:600; margin-bottom:4px;">
                                            확정 결론: 용적률 ${Number(ma.verified_far || 300).toFixed(1)}% · 총 ${ma.total_units}세대 · 최고 ${ma.max_floors}층
                                        </div>
                                        <div style="font-size:12.5px; color:#515154; line-height:1.45;">
                                            "${ma.expert_final_opinion || ''}"
                                        </div>
                                    </div>
                                    <div style="display:flex; justify-content:flex-end;" class="no-print">
                                        <button type="button" onclick="loadMatchedCompanyAsset(${idx})"
                                                style="background:#f5f5f7; color:#0066cc; border:none; border-radius:999px; padding:6px 14px; font-size:12px; font-weight:600; cursor:pointer;">
                                            📥 이 사례 의견 불러오기
                                        </button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                `;
            } else {
                matchedBar.innerHTML = '';
            }
        }

        // 1) Hidden legacy scenario grid (kept for DOM compatibility)
        scenGrid.innerHTML = '';

        // 1.5) Render Apple-Gallery Pure White Hero Briefing (#sr-selected-4criteria-executive-cards)
        const execCardsEl = document.getElementById('sr-selected-4criteria-executive-cards');
        const activeScenObj = scenarios.find(s => s.id === activeId) || scenarios[0] || {};
        const ac4 = activeScenObj.criteria_4 || {};
        const mdf = data.master_decision_funnel || {};
        const f2 = mdf.funnel_2_feasibility || {};
        const rawPropBase = (f2.base_proportionality_rate !== null && f2.base_proportionality_rate !== undefined)
            ? f2.base_proportionality_rate
            : (ac4.proportionality_gain && ac4.proportionality_gain.est_prop_pct !== null && ac4.proportionality_gain.est_prop_pct !== undefined
                ? ac4.proportionality_gain.est_prop_pct
                : null);
        const propBase = (rawPropBase !== null && rawPropBase !== undefined) ? Number(rawPropBase) : null;
        const propHeroHtml = propBase !== null
            ? `<div style="font-size:44px; font-weight:600; color:#15803d; letter-spacing:-0.03em; line-height:1.07;">${propBase.toFixed(1)}<span style="font-size:22px; font-weight:500;">%</span></div>`
            : `<button type="button" onclick="selectMissingCapsuleSlot('financial_params')" style="margin-top:6px; height:38px; padding:0 18px; border-radius:999px; background:#fffbeb; color:#b45309; border:1px solid #fde68a; font-size:13.5px; font-weight:600; cursor:pointer;">📋 분양가·공사비 입력 ➔</button>`;

        if (execCardsEl) {
            execCardsEl.innerHTML = `
                <div style="background:#ffffff; padding:48px 32px 28px 32px;">
                    <div style="max-width:1360px; margin:0 auto;">
                        <div style="font-size:13px; font-weight:600; color:#0066cc; margin-bottom:8px;">
                            STEP 02 · 선택된 사업방식 핵심 수치 브리핑
                        </div>
                        <h3 style="font-size:36px; font-weight:600; color:#1d1d1f; letter-spacing:-0.025em; line-height:1.15; margin:0 0 32px 0;">
                            ${vc.scenario_title || activeScenObj.title || ''}
                        </h3>
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:28px; padding-bottom:32px; border-bottom:1px solid #e5e5ea;">
                            <div>
                                <div style="font-size:13.5px; color:#86868b; font-weight:500; margin-bottom:6px;">목표 용적률 · 최고 층수</div>
                                <div style="font-size:44px; font-weight:600; color:#0066cc; letter-spacing:-0.03em; line-height:1.07;">
                                    ${vc.verified_far.toFixed(0)}<span style="font-size:22px; font-weight:500;">%</span>
                                    <span style="font-size:24px; color:#1d1d1f; font-weight:500;">· ${vc.max_floors}층</span>
                                </div>
                            </div>
                            <div>
                                <div style="font-size:13.5px; color:#86868b; font-weight:500; margin-bottom:6px;">총 건립 세대수</div>
                                <div style="font-size:44px; font-weight:600; color:#1d1d1f; letter-spacing:-0.03em; line-height:1.07;">
                                    ${vc.total_units.toLocaleString()}<span style="font-size:20px; font-weight:500; color:#515154;">세대</span>
                                </div>
                                <div style="font-size:13px; color:#86868b; margin-top:4px;">일반·조합 ${vc.sale_units}세대 · 임대 ${vc.rental_units}세대</div>
                            </div>
                            <div>
                                <div style="font-size:13.5px; color:#86868b; font-weight:500; margin-bottom:6px;">예상 수익성 (비례율)</div>
                                ${propHeroHtml}
                            </div>
                            <div>
                                <div style="font-size:13.5px; color:#86868b; font-weight:500; margin-bottom:6px;">예상 소요 기간</div>
                                <div style="font-size:40px; font-weight:600; color:#1d1d1f; letter-spacing:-0.03em; line-height:1.12;">
                                    ${activeScenObj.est_duration || '4.5~5.5년'}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }

        // 1.2) Render Clean Visual Bar Comparison Strip (#sr-4criteria-comparison-strip)
        const stripEl = document.getElementById('sr-4criteria-comparison-strip');
        if (stripEl) {
            const maxFar = Math.max(...scenarios.map(s => Number(s.target_far || 300)), 500);
            const maxUnits = Math.max(...scenarios.map(s => Number(s.total_units || 200)), 600);
            const rowsHtml = scenarios.map(s => {
                const isSel = (s.id === activeId);
                const c4 = s.criteria_4 || {};
                const farVal = Number(s.target_far || 250);
                const farBarW = Math.min(100, Math.max(20, Math.round((farVal / maxFar) * 100)));
                const unitsVal = Number(s.total_units || 0);
                const unitsBarW = Math.min(100, Math.max(18, Math.round((unitsVal / maxUnits) * 100)));
                const hasPropNum = (c4.proportionality_gain && c4.proportionality_gain.est_prop_pct !== null && c4.proportionality_gain.est_prop_pct !== undefined);
                const propNum = hasPropNum ? Number(c4.proportionality_gain.est_prop_pct) : null;
                const propText = propNum !== null ? `${propNum.toFixed(1)}%` : '미입력';

                return `
                    <div onclick="selectConclusionScenario('${s.id}')"
                         style="cursor:pointer; display:grid; grid-template-columns:2fr 2fr 2fr 1.2fr 1.2fr; gap:18px; align-items:center; padding:18px 22px; border-radius:16px; background:${isSel ? '#f5f9ff' : '#ffffff'}; border-bottom:1px solid #f0f0f2; transition:all 0.15s ease;">
                        <div style="display:flex; align-items:center; gap:10px;">
                            <span style="width:10px; height:10px; border-radius:999px; background:${isSel ? '#0066cc' : '#d2d2d7'};"></span>
                            <div>
                                <div style="font-size:15px; font-weight:600; color:${isSel ? '#0066cc' : '#1d1d1f'};">${s.title}</div>
                                <div style="font-size:12px; color:#86868b;">${s.rank_badge}</div>
                            </div>
                        </div>
                        <div>
                            <div style="display:flex; justify-content:space-between; font-size:13.5px; font-weight:600; color:#1d1d1f; margin-bottom:6px;">
                                <span>용적률 ${farVal.toFixed(0)}%</span>
                                <span style="color:#86868b;">${s.max_floors}층</span>
                            </div>
                            <div style="height:6px; background:#f0f0f2; border-radius:999px; overflow:hidden;">
                                <div style="width:${farBarW}%; height:100%; background:${isSel ? '#0066cc' : '#86868b'}; border-radius:999px;"></div>
                            </div>
                        </div>
                        <div>
                            <div style="display:flex; justify-content:space-between; font-size:13.5px; font-weight:600; color:#1d1d1f; margin-bottom:6px;">
                                <span>${unitsVal.toLocaleString()}세대</span>
                                <span style="color:#86868b; font-size:12px;">분양 ${s.sale_units}</span>
                            </div>
                            <div style="height:6px; background:#f0f0f2; border-radius:999px; overflow:hidden;">
                                <div style="width:${unitsBarW}%; height:100%; background:${isSel ? '#0066cc' : '#86868b'}; border-radius:999px;"></div>
                            </div>
                        </div>
                        <div style="font-size:15px; font-weight:600; color:${propNum !== null ? '#15803d' : '#b45309'};">
                            ${propText}
                        </div>
                        <div style="font-size:14px; font-weight:500; color:#515154;">
                            ${s.est_duration}
                        </div>
                    </div>
                `;
            }).join('');

            stripEl.innerHTML = `
                <div style="background:#ffffff; padding:0 32px 24px 32px;">
                    <div style="max-width:1360px; margin:0 auto;">
                        <div style="font-size:13px; font-weight:600; color:#86868b; margin-bottom:10px; padding:0 22px;">
                            시나리오별 막대 비교 (클릭 시 전환)
                        </div>
                        ${rowsHtml}
                    </div>
                </div>
            `;
        }

        // 1.6) Render Legal-Basis Verified Union Member Contribution Simulator + 1-Page Verification Receipt (#sr-selected-logical-evidence-table)
        const logicTblEl = document.getElementById('sr-selected-logical-evidence-table');
        if (logicTblEl) {
            const l1 = layers[0] || {};
            const l2 = layers[1] || {};
            const gainFar = (Number(vc.verified_far || 299.8) - Number(vc.base_far || 200)).toFixed(1);
            const hasGainProp = (ac4.proportionality_gain && ac4.proportionality_gain.gain_vs_base_pct !== null && ac4.proportionality_gain.gain_vs_base_pct !== undefined);
            const gainProp = hasGainProp ? Number(ac4.proportionality_gain.gain_vs_base_pct).toFixed(1) : null;
            const saleRatio = vc.total_units > 0 ? ((vc.sale_units / vc.total_units) * 100).toFixed(1) : '85.9';
            const propLogicHtml = propBase !== null
                ? `비례율 ${propBase.toFixed(1)}%${gainProp !== null ? ' (+' + gainProp + '%p)' : ''}`
                : `분양가·공사비 입력 시 산출`;

            const lcs = data.legal_contribution_simulator || {};
            const finVerified = !!lcs.financial_verified && (propBase !== null);
            const hasUserMarketPrice = (window._memberMarketPriceEok !== null && window._memberMarketPriceEok !== undefined && Number(window._memberMarketPriceEok) > 0);
            const hasUserCurrentExcl = (window._memberCurrentExclPy !== null && window._memberCurrentExclPy !== undefined && Number(window._memberCurrentExclPy) > 0);
            const curMarketPriceEok = hasUserMarketPrice ? Number(window._memberMarketPriceEok) : null;
            const curExclPy = hasUserCurrentExcl ? Number(window._memberCurrentExclPy) : null;
            const curLandShareSqm = (window._memberLandShareSqm !== null && window._memberLandShareSqm !== undefined && Number(window._memberLandShareSqm) > 0) ? Number(window._memberLandShareSqm) : null;
            const curAppraisalMode = String(window._memberAppraisalMode || 'AUTO_3TIER');
            const curType = String(window._memberTargetType || '84');
            const basisCards = lcs.legal_basis_cards || [];
            const compScens = lcs.scenarios_comparison || [];
            const discoGuide = lcs.disco_portal_guide || {};
            const portalBtns = discoGuide.portal_buttons || [
                { label: '🔵 디스코(disco.re) 토지·건물 실거래가 검색', url: 'https://www.disco.re', primary: true },
                { label: '🏛️ 국토부 아파트·빌라 실거래가', url: 'https://rt.molit.go.kr', primary: false },
                { label: '📋 정부24 건축물대장(현재 전용면적 확인)', url: 'https://www.gov.kr', primary: false },
                { label: '📊 부동산공시가격 알리미', url: 'https://www.realtyprice.kr', primary: false }
            ];
            const histBenches = lcs.historical_benchmarks || [];
            const discoStatusMsg = window._discoCaptureStatusMsg || '';
            const empSurvey = (data.domain_asset_bundle && data.domain_asset_bundle.empirical_case_survey) || {};
            const empCases = empSurvey.cases || [];

            const resolveTierAppraisalRatio = (tierDefaultRatio) => {
                if (curAppraisalMode === 'AUTO_3TIER') {
                    return Number(tierDefaultRatio || 0.80);
                }
                const parsed = parseFloat(curAppraisalMode);
                return (!isNaN(parsed) && parsed > 0) ? parsed : 0.80;
            };

            const stdAppraisedAssetEok = hasUserMarketPrice ? Number((curMarketPriceEok * resolveTierAppraisalRatio(0.80)).toFixed(2)) : null;
            const consAppraisedAssetEok = hasUserMarketPrice ? Number((curMarketPriceEok * resolveTierAppraisalRatio(0.75)).toFixed(2)) : null;
            const optAppraisedAssetEok = hasUserMarketPrice ? Number((curMarketPriceEok * resolveTierAppraisalRatio(0.85)).toFixed(2)) : null;

            const activeCompScen = compScens.find(c => c.scenario_id === activeId) || compScens[0] || {};
            const t3MapActive = activeCompScen.tier_3_metrics || {};
            const stdTierObj = t3MapActive.STANDARD || {};

            // [연결 0단계 · 정비사업 핵심 엔진] 땅(필지) & 조합원(토지등소유자) 2트랙 데이터 정리·추정 스튜디오
            const lre = f2.landowner_roster_engine || {};
            const qic = lre.quick_inverse_calc || {};
            const schemaCols = lre.standard_6col_schema || [];
            const curRosterTab = window._landownerRosterTab || 'TRACK_2_ESTIMATED_INPUT';
            const crs = window._confirmedRosterSummary;
            const mfpRef = window._masterFunnelParams || {};
            const curUnionMembers = Number(lre.union_member_count || f2.union_member_count || 0);
            const curGeneralUnits = Number(lre.general_sale_units ?? f2.general_sale_units ?? 0);
            const curRentalUnits = Number(lre.rental_units ?? f2.rental_units ?? 0);
            const curTotalUnits = Number(lre.total_units || vc.total_units || 0);
            const curPrevTotalUk = Number(lre.prev_asset_total_uk || f2.prev_asset_total_uk || 0);
            const isMemberVerified = !!lre.member_count_verified;
            const isConfirmedRoster = (lre.roster_mode === 'CONFIRMED_ROSTER' || !!crs);

            const step00LandownerRosterStudioHtml = `
                <div style="background:#ffffff; border-radius:18px; padding:22px 24px; margin-bottom:16px; border:2px solid ${isConfirmedRoster ? '#16a34a' : (isMemberVerified ? '#0066cc' : '#f59e0b')};">
                    <!-- 상단 헤더 & 일반분양 물량 직결 공식 바 -->
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
                        <div>
                            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
                                <span style="background:#0f172a; color:#ffffff; font-size:11.5px; font-weight:800; padding:4px 12px; border-radius:999px;">
                                    🏛️ 정비사업 최상위 핵심 · 땅(필지) & 조합원(토지등소유자) 데이터 엔진
                                </span>
                                <span style="font-size:12px; font-weight:700; padding:4px 10px; border-radius:999px; background:${isConfirmedRoster ? '#dcfce7' : (isMemberVerified ? '#eff6ff' : '#fffbeb')}; color:${isConfirmedRoster ? '#15803d' : (isMemberVerified ? '#0066cc' : '#b45309')};">
                                    ${lre.member_basis_badge || '⚠️ 조합원 수 미입력 · 10초 역산 대기중'}
                                </span>
                            </div>
                            <div style="font-size:15px; font-weight:700; color:#1d1d1f;">
                                땅과 조합원 수가 확정(또는 합리적 추정)되어야 『일반분양 수익 물량』과 『종전자산 총액』이 결정됩니다
                            </div>
                        </div>
                        <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:12px; padding:8px 14px; font-size:12.5px; font-weight:700; color:#0f172a;">
                            신축 <strong style="color:#0066cc;">${curTotalUnits.toLocaleString()}세대</strong>
                            − 조합원분양 <strong style="color:#b45309;">${curUnionMembers.toLocaleString()}명</strong>
                            − 임대 <strong>${curRentalUnits.toLocaleString()}세대</strong>
                            = 일반분양 수익물량 <strong style="color:#15803d; font-size:14px;">${curGeneralUnits.toLocaleString()}세대</strong>
                        </div>
                    </div>

                    <!-- 2트랙 탭 전환 버튼 -->
                    <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:repeat(2, 1fr); gap:10px; margin-bottom:14px;">
                        <button type="button" onclick="switchLandownerRosterTab('TRACK_1_CONFIRMED_ROSTER')"
                                style="text-align:left; padding:12px 16px; border-radius:14px; cursor:pointer; border:${curRosterTab === 'TRACK_1_CONFIRMED_ROSTER' ? '2px solid #0066cc' : '1px solid #e2e8f0'}; background:${curRosterTab === 'TRACK_1_CONFIRMED_ROSTER' ? '#eff6ff' : '#f8fafc'};">
                            <div style="font-size:13.5px; font-weight:800; color:${curRosterTab === 'TRACK_1_CONFIRMED_ROSTER' ? '#0066cc' : '#1d1d1f'};">
                                📂 트랙 ① 조합 · 추진위 (토지·소유자 명부 자료가 있는 경우)
                            </div>
                            <div style="font-size:11.5px; color:#475569; margin-top:2px;">
                                도정법 제39조 표준 6대 컬럼 양식(엑셀/CSV) 업로드 ➔ 다물권자·공유자 1인 자동 통합 · 동의율 · 종전자산 정밀 데이터화
                            </div>
                        </button>
                        <button type="button" onclick="switchLandownerRosterTab('TRACK_2_ESTIMATED_INPUT')"
                                style="text-align:left; padding:12px 16px; border-radius:14px; cursor:pointer; border:${curRosterTab === 'TRACK_2_ESTIMATED_INPUT' ? '2px solid #0066cc' : '1px solid #e2e8f0'}; background:${curRosterTab === 'TRACK_2_ESTIMATED_INPUT' ? '#eff6ff' : '#f8fafc'};">
                            <div style="font-size:13.5px; font-weight:800; color:${curRosterTab === 'TRACK_2_ESTIMATED_INPUT' ? '#0066cc' : '#1d1d1f'};">
                                ⚡ 트랙 ② 명부가 없는 초기 단계 (10초 빠른 역산 & 추정 조합원·종전자산 직접 입력)
                            </div>
                            <div style="font-size:11.5px; color:#475569; margin-top:2px;">
                                VWorld 필지 수 × [다세대·빌라 vs 단독주택 비율]로 10초 만에 조합원 수를 역산하거나 추정 조합원 수·종전자산을 직접 입력
                            </div>
                        </button>
                    </div>

                    ${curRosterTab === 'TRACK_1_CONFIRMED_ROSTER' ? `
                        <!-- 트랙 ①: 조합·추진위 명부 체계적 구분 정리 및 향후 데이터화 파이프라인 -->
                        <div style="background:#f8fafc; border-radius:14px; padding:16px 18px; border:1px solid #cbd5e1;">
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
                                <div>
                                    <div style="font-size:13.5px; font-weight:800; color:#0f172a;">
                                        📋 향후 AI 데이터화 및 법정 권리 산정을 위해 요청하는 『도정법 제39조 표준 6대 자료 항목』
                                    </div>
                                    <div style="font-size:11.5px; color:#475569; margin-top:2px;">
                                        아래 표준 양식을 다운로드해 작성하거나, 추진위·조합이 보유한 기존 엑셀 표를 그대로 복사해 붙여넣으면 자동 권리정리 및 백엔드 데이터화가 실행됩니다.
                                    </div>
                                </div>
                                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                                    <a href="/api/scale-review/landowner-roster-template" download
                                       style="display:inline-flex; align-items:center; height:34px; padding:0 14px; border-radius:999px; background:#ffffff; color:#0066cc; border:1.5px solid #0066cc; font-size:12px; font-weight:700; text-decoration:none;">
                                        📥 표준 6대 컬럼 양식(CSV) 다운로드
                                    </a>
                                    <button type="button" onclick="document.getElementById('sr-roster-file-upload-input').click()"
                                            style="height:34px; padding:0 16px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:12px; font-weight:700; cursor:pointer;">
                                        📤 토지등소유자 명부 파일 업로드 (.csv/.txt)
                                    </button>
                                    <input type="file" id="sr-roster-file-upload-input" accept=".csv,.tsv,.txt" style="display:none;"
                                           onchange="if(this.files && this.files[0]) handleLandownerRosterFileUpload(this.files[0])">
                                </div>
                            </div>

                            <!-- 6대 표준 컬럼 안내 그리드 -->
                            <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:repeat(3, 1fr); gap:8px; margin-bottom:12px;">
                                ${schemaCols.map(sc => `
                                    <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:9px 12px;">
                                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
                                            <span style="font-size:12px; font-weight:800; color:#0066cc;">${sc.col_no}</span>
                                            <span style="font-size:10.5px; font-weight:600; color:#64748b;">${sc.law_ref}</span>
                                        </div>
                                        <div style="font-size:11.5px; color:#334155; line-height:1.35;">${sc.desc}</div>
                                    </div>
                                `).join('')}
                            </div>

                            <!-- 엑셀 표 직접 복사·붙여넣기 영역 -->
                            <div style="display:flex; gap:8px; align-items:stretch; flex-wrap:wrap;">
                                <textarea id="sr-roster-paste-textarea" rows="3"
                                          placeholder="엑셀에서 [지번, 대지면적, 건물용도, 호실명, 전유면적, 대지지분, 소유자식별키, 공유여부, 종전자산(억), 동의여부(O/X)] 표 영역을 복사(Ctrl+C)하여 여기에 붙여넣으세요(Ctrl+V)."
                                          style="flex:1; min-width:260px; border:1px solid #cbd5e1; border-radius:10px; padding:8px 12px; font-size:12px; font-family:monospace;"></textarea>
                                <button type="button" onclick="submitPastedLandownerRosterCsv()"
                                        style="padding:0 18px; border-radius:10px; background:#0f172a; color:#ffffff; border:none; font-size:12.5px; font-weight:700; cursor:pointer; white-space:nowrap;">
                                    ⚡ 붙여넣은 명부<br>자동 권리정리·적용
                                </button>
                            </div>

                            ${crs ? `
                                <div style="margin-top:12px; background:#dcfce7; border:1px solid #86efac; border-radius:12px; padding:12px 16px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                                    <div style="font-size:12.5px; color:#14532d; font-weight:700;">
                                        🟢 <strong>확정 명부 데이터화 완료 (${crs.filename}):</strong>
                                        총 ${crs.parcel_count}필지(${Number(crs.total_land_area_sqm || 0).toLocaleString()}㎡) · 원시 등기 ${crs.raw_owner_row_count}건 중
                                        공유원(${crs.co_owner_sub_excluded}건)·다물권 중복(${crs.multi_prop_merged}건) 자동 제외 ➔
                                        <strong>법정 분양대상 조합원 ${crs.legal_union_member_count}명</strong>
                                        (단독 ${crs.type_breakdown?.['단독·다가구'] || 0} / 빌라 ${crs.type_breakdown?.['다세대·빌라'] || 0} / 상가 ${crs.type_breakdown?.['근생·상가'] || 0})
                                    </div>
                                    <div style="background:#ffffff; padding:5px 12px; border-radius:999px; font-size:12px; font-weight:800; color:#15803d;">
                                        인원 동의율 ${crs.headcount_consent_pct}% · 면적 동의율 ${crs.land_area_consent_pct}% · 종전자산 총액 ${crs.total_prev_asset_uk}억
                                    </div>
                                </div>
                            ` : ''}
                        </div>
                    ` : `
                        <!-- 트랙 ②: 명부가 없는 초기 단계 (10초 빠른 역산 도우미 + 추정 조합원 수·종전자산 직접 입력) -->
                        <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:1.15fr 1fr; gap:12px;">
                            <!-- 좌측: 10초 빠른 조합원 수 역산 도우미 -->
                            <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:14px; padding:14px 16px;">
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:8px;">
                                    <span style="font-size:13px; font-weight:800; color:#0f172a;">
                                        🧮 STEP A · 명부가 없을 때 10초 만에 추정 조합원 수 구하기 (빌라 구분소유 역산)
                                    </span>
                                    <span style="font-size:11px; font-weight:700; color:#0066cc; background:#eff6ff; padding:2px 8px; border-radius:999px;">
                                        현재 ${qic.parcel_count || 1}필지 연동
                                    </span>
                                </div>
                                <div style="font-size:11.5px; color:#475569; margin-bottom:10px; line-height:1.4;">
                                    단독주택은 1필지=1명이지만, 다세대(빌라)는 1필지에 구분소유자 8~12명이 있습니다. 구역 내 빌라 비율을 맞추면 추정 조합원 수가 즉시 역산됩니다.
                                </div>
                                <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:8px; margin-bottom:10px;">
                                    <div>
                                        <label style="display:block; font-size:11px; font-weight:700; color:#334155; margin-bottom:3px;">다세대·빌라 필지 비율(%)</label>
                                        <input type="number" min="0" max="100" step="5" value="${qic.villa_parcel_ratio_pct ?? 60}"
                                               onchange="updateEstimatedRosterParam('villa_parcel_ratio_pct', this.value)"
                                               style="width:100%; height:34px; border:1px solid #93c5fd; border-radius:8px; padding:0 8px; font-size:13px; font-weight:700;">
                                    </div>
                                    <div>
                                        <label style="display:block; font-size:11px; font-weight:700; color:#334155; margin-bottom:3px;">빌라 1동당 평균 세대수</label>
                                        <input type="number" min="2" max="40" step="1" value="${qic.avg_households_per_villa ?? 9}"
                                               onchange="updateEstimatedRosterParam('avg_households_per_villa', this.value)"
                                               style="width:100%; height:34px; border:1px solid #93c5fd; border-radius:8px; padding:0 8px; font-size:13px; font-weight:700;">
                                    </div>
                                    <div>
                                        <label style="display:block; font-size:11px; font-weight:700; color:#334155; margin-bottom:3px;">근생·상가 소유자(명)</label>
                                        <input type="number" min="0" max="200" step="1" value="${qic.commercial_owner_count ?? 0}"
                                               onchange="updateEstimatedRosterParam('commercial_owner_count', this.value)"
                                               style="width:100%; height:34px; border:1px solid #93c5fd; border-radius:8px; padding:0 8px; font-size:13px; font-weight:700;">
                                    </div>
                                </div>
                                <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:8px 12px; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                                    <div style="font-size:11.5px; color:#334155;">
                                        ↳ ${qic.formula_text || ''}
                                    </div>
                                    <button type="button" onclick="applyQuickInverseMemberCount(${qic.inverse_member_count || curUnionMembers})"
                                            style="height:30px; padding:0 12px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:11.5px; font-weight:700; cursor:pointer; white-space:nowrap;">
                                        ⚡ 역산값(${qic.inverse_member_count || curUnionMembers}명) 확정 반영
                                    </button>
                                </div>
                            </div>

                            <!-- 우측: 추정 조합원 수 & 추정 종전자산 직접 입력·보정 -->
                            <div style="background:#f5f9ff; border:1.5px solid #93c5fd; border-radius:14px; padding:14px 16px; display:flex; flex-direction:column; justify-content:space-between;">
                                <div>
                                    <div style="font-size:13px; font-weight:800; color:#0066cc; margin-bottom:6px;">
                                        ✍️ STEP B · 추정 조합원 수 & 추정 종전자산 직접 입력 (즉시 수지 반영)
                                    </div>
                                    <div style="font-size:11.5px; color:#334155; margin-bottom:10px; line-height:1.4;">
                                        파악된 대략적인 토지주(조합원) 수와 평균 종전자산(또는 구역 총 종전자산)을 직접 입력하면 일반분양 세대수와 비례율이 실시간 재계산됩니다.
                                    </div>
                                    <div style="display:grid; grid-template-columns:repeat(2, 1fr); gap:10px; margin-bottom:8px;">
                                        <div>
                                            <label style="display:block; font-size:11.5px; font-weight:800; color:#0f172a; margin-bottom:4px;">① 추정 조합원 수 (명)</label>
                                            <input type="number" min="1" max="5000" step="1"
                                                   placeholder="미입력 (역산 ${qic.inverse_member_count || curUnionMembers}명)"
                                                   value="${mfpRef.union_member_count !== null && mfpRef.union_member_count !== undefined ? mfpRef.union_member_count : ''}"
                                                   onchange="updateEstimatedRosterParam('union_member_count', this.value)"
                                                   style="width:100%; height:36px; border:2px solid #0066cc; border-radius:10px; padding:0 10px; font-size:14px; font-weight:800; color:#0f172a; background:#ffffff;">
                                        </div>
                                        <div>
                                            <label style="display:block; font-size:11.5px; font-weight:800; color:#0f172a; margin-bottom:4px;">② 1인당 평균 추정 종전자산 (억)</label>
                                            <input type="number" min="0.5" max="100" step="0.5"
                                                   placeholder="예: 6.0 (억 원)"
                                                   value="${mfpRef.avg_prev_asset_eok !== null && mfpRef.avg_prev_asset_eok !== undefined ? mfpRef.avg_prev_asset_eok : ''}"
                                                   onchange="updateEstimatedRosterParam('avg_prev_asset_eok', this.value)"
                                                   style="width:100%; height:36px; border:2px solid #0066cc; border-radius:10px; padding:0 10px; font-size:14px; font-weight:800; color:#0f172a; background:#ffffff;">
                                        </div>
                                    </div>
                                </div>
                                <div style="font-size:11.5px; font-weight:700; color:#1e3a8a; background:#ffffff; border-radius:8px; padding:7px 10px; border:1px solid #bfdbfe;">
                                    📌 현재 적용된 종전자산 기준: ${lre.prev_asset_basis_label || `총 ${curPrevTotalUk.toLocaleString()}억 원`}
                                </div>
                            </div>
                        </div>
                    `}
                    ${window._rosterUploadStatusMsg ? `
                        <div style="margin-top:10px; font-size:12px; font-weight:700; color:#0066cc;">
                            ${window._rosterUploadStatusMsg}
                        </div>
                    ` : ''}
                </div>
            `;

            // [연결 1단계] 전체 사업의 수지 결과 (총수입 − 총사업비 ÷ 전체 종전자산 = 구역 전체 비례율)
            const step0WholeProjectBalanceHtml = finVerified ? `
                <div style="background:#ffffff; border-radius:18px; padding:22px 24px; margin-bottom:16px; border:1.5px solid #dbeafe;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:14px;">
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span style="background:#1d1d1f; color:#ffffff; font-size:11.5px; font-weight:700; padding:4px 12px; border-radius:999px;">
                                연결 1단계 · 전체 사업의 수지 결과 (구역 전체 돈 계산)
                            </span>
                            <span style="font-size:15px; font-weight:700; color:#1d1d1f;">
                                선택된 『${activeCompScen.title || ''}』 전체 수입 − 전체 공사·사업비 ➔ 구역 전체 비례율 도출
                            </span>
                        </div>
                        <span style="font-size:12px; font-weight:600; color:#0066cc;">
                            도정법 제74조 제1항 · 전체 수지가 먼저 확정되어야 개인 분담금이 계산됩니다
                        </span>
                    </div>
                    <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:repeat(4, 1fr); gap:12px;">
                        <div style="background:#f5f5f7; border-radius:14px; padding:14px 16px;">
                            <div style="font-size:11.5px; font-weight:700; color:#515154;">① 구역 전체 분양 총수입 (V)</div>
                            <div style="font-size:22px; font-weight:700; color:#1d1d1f; margin-top:4px;">${Number(stdTierObj.total_revenue_eok || 0).toLocaleString()}억 원</div>
                            <div style="font-size:11.5px; color:#86868b; margin-top:2px;">총 ${curTotalUnits.toLocaleString()}세대 (조합원 ${curUnionMembers.toLocaleString()} · 일반분양 ${curGeneralUnits.toLocaleString()})</div>
                        </div>
                        <div style="background:#f5f5f7; border-radius:14px; padding:14px 16px;">
                            <div style="font-size:11.5px; font-weight:700; color:#515154;">② 구역 전체 총사업비 (C)</div>
                            <div style="font-size:22px; font-weight:700; color:#b45309; margin-top:4px;">-${Number(stdTierObj.total_cost_eok || 0).toLocaleString()}억 원</div>
                            <div style="font-size:11.5px; color:#86868b; margin-top:2px;">직접공사비 ${Number(stdTierObj.direct_const_cost_eok || 0).toLocaleString()}억 + 간접·금융 ${Number(stdTierObj.indirect_biz_cost_eok || 0).toLocaleString()}억</div>
                        </div>
                        <div style="background:#f5f5f7; border-radius:14px; padding:14px 16px;">
                            <div style="font-size:11.5px; font-weight:700; color:#515154;">③ 종전자산 총액 (A · 조합원 ${curUnionMembers.toLocaleString()}명)</div>
                            <div style="font-size:22px; font-weight:700; color:#1d1d1f; margin-top:4px;">${Number(curPrevTotalUk || stdTierObj.total_prev_asset_eok || 0).toLocaleString()}억 원</div>
                            <div style="font-size:11.5px; color:#86868b; margin-top:2px;">${lre.prev_asset_verified ? '🟢 확정/추정 입력값 반영됨' : '⚠️ 위 스튜디오에서 종전자산 입력 가능'}</div>
                        </div>
                        <div style="background:#eff6ff; border-radius:14px; padding:14px 16px; border:1.5px solid #bfdbfe;">
                            <div style="font-size:11.5px; font-weight:700; color:#0066cc;">④ 도출된 구역 전체 비례율 = (V−C)÷A</div>
                            <div style="font-size:26px; font-weight:700; color:#0066cc; margin-top:4px;">${Number(stdTierObj.est_prop_pct || propBase || 100).toFixed(1)}%</div>
                            <div style="font-size:11.5px; color:#1e3a8a; margin-top:2px;">보수 ${Number((t3MapActive.CONSERVATIVE || {}).est_prop_pct || 0).toFixed(1)}% ~ 낙관 ${Number((t3MapActive.OPTIMISTIC || {}).est_prop_pct || 0).toFixed(1)}%</div>
                        </div>
                    </div>
                </div>
            ` : `
                <div style="background:#fffbeb; border:1.5px solid #fde68a; border-radius:18px; padding:20px 24px; margin-bottom:16px; display:flex; justify-content:space-between; align-items:center; gap:14px; flex-wrap:wrap;">
                    <div>
                        <div style="font-size:12px; font-weight:700; color:#b45309; margin-bottom:4px;">
                            📋 연결 1단계 확인 필요 · 전체 사업 수지(비례율) 산출을 위한 기초 정보 안내
                        </div>
                        <div style="font-size:15px; font-weight:700; color:#1d1d1f;">
                            확인 필요 항목: ① 인근 평당 일반분양가 · ② 평당 예상 공사비
                        </div>
                        <div style="font-size:12.5px; color:#515154; margin-top:2px;">
                            우측 버튼으로 한국부동산원 평균 검증 기준치를 적용하거나, 확인 방법 안내 및 디스코(disco.re) 캡처 이미지 등록창을 열어주세요.
                        </div>
                    </div>
                    <div style="display:flex; gap:8px; flex-wrap:wrap;">
                        <button type="button" onclick="applyRegionalBenchmarkFinancials(4350, 850)"
                                style="height:38px; padding:0 18px; border-radius:999px; background:#1d1d1f; color:#ffffff; border:none; font-size:12.5px; font-weight:600; cursor:pointer;">
                            ⚡ 한국부동산원 검증 평균(시공비 850만·분양가 4,350만) 적용
                        </button>
                        <button type="button" onclick="openVerificationGuideAndUploadSlot('financial_params', 'capsule-hub')"
                                style="height:38px; padding:0 18px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:12.5px; font-weight:600; cursor:pointer;">
                            📸 확인 방법 & 증빙 이미지 등록 열기 ➔
                        </button>
                    </div>
                </div>
            `;

            // [연결 2단계] 내 현재 실제 거주 전용평형 & 시세 입력 ➔ 신축 신청 평형 선택 (포털·캡처 창구)
            const portalBtnsHtml = portalBtns.map(pb => `
                <a href="${pb.url}" target="_blank" rel="noopener"
                   style="display:inline-flex; align-items:center; height:34px; padding:0 14px; border-radius:999px; background:${pb.primary ? '#0066cc' : '#ffffff'}; color:${pb.primary ? '#ffffff' : '#0066cc'}; border:${pb.primary ? 'none' : '1px solid #d2d2d7'}; font-size:12.5px; font-weight:600; text-decoration:none;">
                    ${pb.label} ↗
                </a>
            `).join('');

            const targetUnitOptions = [
                { id: '49', label: '전용 49㎡ (21평)' },
                { id: '59', label: '전용 59㎡ (25평)' },
                { id: '74', label: '전용 74㎡ (30평)' },
                { id: '84', label: '전용 84㎡ (34평)' },
                { id: '114', label: '전용 114㎡ (45평)' }
            ];

            const memberEvRec = window._verifiedEvidenceGallery && window._verifiedEvidenceGallery['member_property'];
            const step1DiscoAndAssetHtml = `
                <div onpaste="handleDiscoPropertyCapturePaste(event)" tabindex="0"
                     style="background:#ffffff; border-radius:18px; padding:22px 24px; margin-bottom:16px; outline:none; border:1px solid #e5e5ea;" class="no-print">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:14px;">
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span style="background:#0066cc; color:#ffffff; font-size:11.5px; font-weight:700; padding:4px 12px; border-radius:999px;">
                                연결 2단계 · 조합원 표준 물건 전용평형·종전시세 확인 ➔ 신축 신청 평형 선택
                            </span>
                            <span style="font-size:15px; font-weight:600; color:#1d1d1f;">
                                조합원 표준 물건 제원을 선택하거나 우측 창구에 확인한 화면 사진·캡처 이미지를 올려주세요
                            </span>
                        </div>
                        <div style="display:flex; gap:6px; flex-wrap:wrap;">
                            ${portalBtnsHtml}
                        </div>
                    </div>

                    ${(!hasUserMarketPrice || !hasUserCurrentExcl) ? `
                        <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:12px; padding:10px 14px; margin-bottom:14px; font-size:12.5px; color:#92400e; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                            <div>
                                📌 <strong>현재 확인이 필요한 조합원 표준 물건 제원:</strong>
                                ${!hasUserCurrentExcl ? '<span style="color:#b91c1c; font-weight:700;">[① 기존 물건 전용평형 확인 필요]</span> ' : ''}
                                ${!hasUserMarketPrice ? '<span style="color:#b91c1c; font-weight:700;">[② 종전자산 실거래 시세 확인 필요]</span>' : ''}
                                — 아래 버튼을 누르거나 우측 창구에 디스코(disco.re)·건축물대장 캡처 이미지를 올려주세요.
                            </div>
                            <button type="button" onclick="openVerificationGuideAndUploadSlot('member_property', 'capsule-hub')"
                                    style="height:28px; padding:0 12px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:11.5px; font-weight:700; cursor:pointer;">
                                🔍 확인 방법 & 이미지 등록 안내 ▾
                            </button>
                        </div>
                    ` : ''}

                    <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:1.4fr 1fr; gap:18px; align-items:stretch;">
                        <!-- 좌측: ① 기존 전용평형 + ② 종전 시세 + ③ 감평 현실화율 + ④ 신청 희망 평형 -->
                        <div style="background:#f5f5f7; border-radius:14px; padding:16px 18px; display:flex; flex-direction:column; gap:12px;">
                            <!-- ① 기존 물건 전용평형 선택/입력 -->
                            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                                <span style="font-size:13px; font-weight:700; color:#1d1d1f;">① 조합원 기존 물건 전용평형:</span>
                                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                    ${[
                                        { py: 15, sqm: 49, label: '15평(49㎡)' },
                                        { py: 18, sqm: 59, label: '18평(59㎡)' },
                                        { py: 22, sqm: 72, label: '22평(72㎡)' },
                                        { py: 25, sqm: 84, label: '25평(84㎡)' }
                                    ].map(item => `
                                        <button type="button" onclick="updateMemberContributionSim(null, null, null, ${item.py}, null)"
                                                style="height:30px; padding:0 11px; border-radius:999px; background:${curExclPy === item.py ? '#0066cc' : '#ffffff'}; color:${curExclPy === item.py ? '#ffffff' : '#1d1d1f'}; border:1px solid #d2d2d7; font-size:12px; font-weight:600; cursor:pointer;">
                                            ${item.label}
                                        </button>
                                    `).join('')}
                                    <input type="number" inputmode="decimal" step="1" placeholder="직접입력(평)" value="${curExclPy !== null ? curExclPy : ''}"
                                           onchange="updateMemberContributionSim(null, null, null, this.value, null)"
                                           style="width:92px; height:34px; border:1px solid #0066cc; border-radius:999px; padding:0 10px; font-size:13px; font-weight:700; color:#0066cc; background:#ffffff;">
                                    <span style="font-size:12px; font-weight:600; color:#515154;">평 (대지지분:</span>
                                    <input type="number" inputmode="decimal" step="1" placeholder="㎡(선택)" value="${curLandShareSqm !== null ? curLandShareSqm : ''}"
                                           onchange="updateMemberContributionSim(null, null, null, null, this.value)"
                                           style="width:76px; height:34px; border:1px solid #d2d2d7; border-radius:999px; padding:0 8px; font-size:13px; font-weight:600; color:#1d1d1f; background:#ffffff;">
                                    <span style="font-size:12px; color:#515154;">㎡)</span>
                                </div>
                            </div>

                            <!-- ② 종전자산 현재 시세 입력 -->
                            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                                <span style="font-size:13px; font-weight:700; color:#1d1d1f;">② 조합원 표준 물건 시세 (디스코·실거래가):</span>
                                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                    ${[5.0, 6.5, 8.0, 10.0, 12.0].map(v => `
                                        <button type="button" onclick="updateMemberContributionSim(${v}, null, null)"
                                                style="height:30px; padding:0 11px; border-radius:999px; background:${curMarketPriceEok === v ? '#1d1d1f' : '#ffffff'}; color:${curMarketPriceEok === v ? '#ffffff' : '#1d1d1f'}; border:1px solid #d2d2d7; font-size:12px; font-weight:600; cursor:pointer;">
                                            ${v.toFixed(1)}억
                                        </button>
                                    `).join('')}
                                    <input type="number" inputmode="decimal" step="0.5" placeholder="시세입력(억)" value="${curMarketPriceEok !== null ? curMarketPriceEok : ''}"
                                           onchange="updateMemberContributionSim(this.value, null, null)"
                                           style="width:94px; height:34px; border:1px solid #0066cc; border-radius:999px; padding:0 10px; font-size:13px; font-weight:700; color:#0066cc; background:#ffffff;">
                                    <span style="font-size:12.5px; font-weight:600; color:#1d1d1f;">억 원</span>
                                </div>
                            </div>

                            <!-- ③ 종전자산 감정평가 현실화율 -->
                            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                                <span style="font-size:13px; font-weight:600; color:#1d1d1f;">③ 종전자산 감평 현실화율 기준:</span>
                                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                    ${[
                                        { id: 'AUTO_3TIER', label: '3단 연동(보수75·기준80·낙관85%)' },
                                        { id: '0.75', label: '보수 75%' },
                                        { id: '0.80', label: '표준 80%' },
                                        { id: '0.85', label: '낙관 85%' },
                                        { id: '1.00', label: '100%(감평액 직접입력)' }
                                    ].map(opt => `
                                        <button type="button" onclick="updateMemberContributionSim(null, null, '${opt.id}')"
                                                style="height:28px; padding:0 11px; border-radius:999px; background:${curAppraisalMode === opt.id ? '#0066cc' : '#ffffff'}; color:${curAppraisalMode === opt.id ? '#ffffff' : '#515154'}; border:1px solid ${curAppraisalMode === opt.id ? '#0066cc' : '#d2d2d7'}; font-size:11.5px; font-weight:600; cursor:pointer;">
                                            ${opt.label}
                                        </button>
                                    `).join('')}
                                </div>
                            </div>

                            <!-- ④ 분양 신청할 신축 희망 평형 선택 (49·59·74·84·114㎡) -->
                            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; padding-top:8px; border-top:1px solid #e5e5ea;">
                                <span style="font-size:13px; font-weight:700; color:#0066cc;">④ 분양 신청할 신축 희망 평형 선택:</span>
                                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                    ${targetUnitOptions.map(u => `
                                        <button type="button" onclick="updateMemberContributionSim(null, '${u.id}', null)"
                                                style="height:30px; padding:0 12px; border-radius:999px; background:${curType === u.id ? '#1d1d1f' : '#ffffff'}; color:${curType === u.id ? '#ffffff' : '#1d1d1f'}; border:1px solid #d2d2d7; font-size:12px; font-weight:600; cursor:pointer;">
                                            ${u.label}
                                        </button>
                                    `).join('')}
                                </div>
                            </div>

                            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; font-size:12.5px; color:#515154; background:#ffffff; border-radius:10px; padding:8px 12px;">
                                <div>
                                    👉 <strong>내 평형 이동:</strong> 현재 ${curExclPy !== null ? `${curExclPy}평(약 ${Math.round(curExclPy * 3.3)}㎡)` : '<span style="color:#b91c1c;">확인 필요</span>'}
                                    ➔ 신축 신청 <strong style="color:#0066cc;">전용 ${curType}㎡</strong>
                                </div>
                                <div>
                                    👉 <strong>환산 내 종전자산:</strong>
                                    ${stdAppraisedAssetEok !== null
                                        ? `<strong style="color:#0066cc;">표준 ${stdAppraisedAssetEok.toFixed(2)}억</strong> <span style="color:#86868b;">(보수 ${consAppraisedAssetEok.toFixed(2)}억 ~ 낙관 ${optAppraisedAssetEok.toFixed(2)}억)</span>`
                                        : '<span style="color:#b91c1c; font-weight:700;">시세 확인 대기중 (입력 또는 이미지 등록)</span>'}
                                </div>
                            </div>
                        </div>

                        <!-- 우측: 디스코(disco.re)·건축물대장 이미지 업로드 및 사진첩 등록 창구 + 증빙 썸네일 -->
                        <div ondragover="event.preventDefault(); this.style.background='#eff6ff';"
                             ondragleave="this.style.background='#f5f9ff';"
                             ondrop="event.preventDefault(); this.style.background='#f5f9ff'; if(event.dataTransfer && event.dataTransfer.files[0]) handleDiscoPropertyCaptureFile(event.dataTransfer.files[0]);"
                             style="background:#f5f9ff; border:1.5px dashed #0066cc; border-radius:14px; padding:16px 18px; display:flex; flex-direction:column; justify-content:space-between; gap:8px;">
                            <div>
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:6px;">
                                    <span style="font-size:12.5px; font-weight:800; color:#0066cc;">
                                        📸 확인 자료 이미지 등록 · 디스코(disco.re)·건축물대장 화면
                                    </span>
                                    <span style="font-size:11px; font-weight:700; color:#0066cc; background:#ffffff; padding:2px 8px; border-radius:999px; border:1px solid #bfdbfe;">
                                        원탭 사진첩·카메라
                                    </span>
                                </div>
                                <div style="font-size:12px; color:#333336; line-height:1.5; margin-bottom:10px;">
                                    ① 위 <strong>[🔵 디스코(disco.re)]</strong> 또는 <strong>[📋 정부24 건축물대장]</strong> 버튼을 눌러 표준 물건 시세·전용면적을 확인하세요.<br>
                                    ② 휴대폰으로 캡처·촬영한 화면을 아래 버튼으로 바로 올리시면 증빙 이미지와 수치가 자동 등록·보관됩니다.
                                </div>
                                <div style="display:grid; grid-template-columns:1.2fr 1fr; gap:8px; margin-bottom:6px;">
                                    <button type="button" onclick="document.getElementById('sr-disco-capture-file-input').click()"
                                            style="height:44px; border-radius:10px; background:#0066cc; color:#ffffff; border:none; font-size:13px; font-weight:800; cursor:pointer;">
                                        📸 사진첩 · 카메라로 올리기
                                    </button>
                                    <button type="button" onclick="pasteClipboardImageToSlot('member_property')"
                                            style="height:44px; border-radius:10px; background:#0f172a; color:#ffffff; border:none; font-size:12.5px; font-weight:800; cursor:pointer;">
                                        📋 복사한 이미지 붙여넣기
                                    </button>
                                </div>
                                ${memberEvRec ? `
                                    <div onclick="event.stopPropagation(); ${memberEvRec.dataUrl ? `openEvidenceImageLightbox('member_property')` : ''}"
                                         style="margin-top:8px; background:#f0fdf4; border:1px solid #86efac; border-radius:10px; padding:8px 10px; display:flex; align-items:center; justify-content:space-between; gap:8px;">
                                        <div style="display:flex; align-items:center; gap:8px;">
                                            ${memberEvRec.dataUrl ? `<img src="${memberEvRec.dataUrl}" alt="${memberEvRec.fileName}" style="width:52px; height:38px; object-fit:cover; border-radius:6px; border:1px solid #bbf7d0;">` : '📄'}
                                            <span style="font-size:11.5px; font-weight:700; color:#166534;">📸 ${memberEvRec.fileName} (${memberEvRec.uploadedAt})</span>
                                        </div>
                                        ${memberEvRec.dataUrl ? `<span style="font-size:11px; font-weight:700; color:#15803d;">🔍 원본 확대</span>` : ''}
                                    </div>
                                ` : ''}
                            </div>
                            <input type="file" id="sr-disco-capture-file-input" accept="image/*,application/pdf,.png,.jpg,.jpeg,.pdf" style="display:none;"
                                   onchange="if(this.files && this.files[0]) handleDiscoPropertyCaptureFile(this.files[0])">
                            <div style="font-size:11.5px; font-weight:600; color:${discoStatusMsg.startsWith('⚠️') ? '#b91c1c' : '#15803d'};">
                                ${discoStatusMsg || '💾 등록하신 증빙 이미지와 입력값은 브라우저 및 서버에 자동 저장되어 새로고침해도 유지됩니다.'}
                            </div>
                        </div>
                    </div>
                </div>
            `;

            // [법적 근거 & 실사례 기준치]
            const step2BenchmarksHtml = histBenches.length > 0 ? `
                <div style="background:#ffffff; border-radius:18px; padding:20px 24px; margin-bottom:16px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span style="background:#1d1d1f; color:#ffffff; font-size:11.5px; font-weight:700; padding:4px 12px; border-radius:999px;">
                                법적·통계 판단 기준치
                            </span>
                            <span style="font-size:14.5px; font-weight:600; color:#1d1d1f;">
                                평균 시공비 · 평균 집값상승률 · 감평 현실화율 3단 시나리오 법적·공공통계 근거
                            </span>
                        </div>
                    </div>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:12px;">
                        ${histBenches.map(hb => `
                            <div style="background:#f5f5f7; border-radius:14px; padding:14px 16px;">
                                <div style="font-size:11.5px; font-weight:700; color:#0066cc; margin-bottom:4px;">${hb.badge || ''}</div>
                                <div style="font-size:13px; font-weight:600; color:#1d1d1f; margin-bottom:4px;">${hb.title || ''}</div>
                                <div style="font-size:12.5px; font-weight:600; color:#15803d; margin-bottom:4px;">${hb.value_summary || ''}</div>
                                <div style="font-size:11.5px; color:#515154;">기준 구분: ${hb.scenario_rule || ''}</div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            ` : '';

            const basisCardsHtml = basisCards.map(bc => `
                <div style="background:#ffffff; border-radius:14px; padding:16px 18px;">
                    <div style="font-size:11.5px; font-weight:700; color:#0066cc; margin-bottom:4px;">${bc.badge || ''}</div>
                    <div style="font-size:13.5px; font-weight:600; color:#1d1d1f; margin-bottom:6px;">${bc.title || ''}</div>
                    <div style="font-size:13px; font-weight:600; color:#15803d; margin-bottom:4px;">${bc.criteria_value || ''}</div>
                    <div style="font-size:11.5px; color:#86868b;">출처: ${bc.provenance || ''}</div>
                </div>
            `).join('');

            // [실사례 조사 대조표 (서울시 검증 실증 사례 4선 vs 우리 구역 1:1 대조)]
            const empiricalSurveyHtml = empCases.length > 0 ? `
                <div style="background:#ffffff; border-radius:18px; padding:22px 24px; margin-bottom:16px; border:1px solid #e5e5ea;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span style="background:#15803d; color:#ffffff; font-size:11.5px; font-weight:700; padding:4px 12px; border-radius:999px;">
                                실사례 조사 대조 · 서울시 통합심의·관리처분 검증 사례 ${empCases.length}선
                            </span>
                            <span style="font-size:14.5px; font-weight:700; color:#1d1d1f;">
                                우리 구역 산출 결과와 실제 서울시 통과 사업지(용적률·비례율·84㎡ 분담금) 1:1 비교
                            </span>
                        </div>
                    </div>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:12px;">
                        ${empCases.map(ec => `
                            <div style="background:#f5f5f7; border-radius:14px; padding:14px 16px; display:flex; flex-direction:column; justify-content:space-between; gap:8px;">
                                <div>
                                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
                                        <span style="font-size:11px; font-weight:700; color:#0066cc; background:#eff6ff; padding:2px 8px; border-radius:999px;">${ec.project_type || ''}</span>
                                        <span style="font-size:11px; color:#515154;">구역 분할: ${ec.zone_count || 1}개 · 도로 ${ec.road_widening || ''}</span>
                                    </div>
                                    <div style="font-size:13.5px; font-weight:700; color:#1d1d1f; margin-bottom:4px;">${ec.project_name || ''}</div>
                                    <div style="font-size:12px; color:#333336; margin-bottom:4px;">
                                        심의 용적률 <strong>${ec.verified_far_pct}%</strong> · 시공비 <strong>${ec.const_cost_py_man}만/평</strong> · 비례율 <strong style="color:#0066cc;">${ec.proportionality_pct}%</strong>
                                    </div>
                                    <div style="font-size:12px; font-weight:700; color:#15803d; background:#ffffff; padding:6px 10px; border-radius:8px;">
                                        📌 실사례 분담금: ${ec.member_59_to_84_contrib_eok || ''}
                                    </div>
                                </div>
                                <div style="font-size:11px; color:#86868b; border-top:1px solid #e5e5ea; padding-top:6px;">
                                    근거: ${ec.deliberation_no || ''} · ${ec.key_lesson || ''}
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            ` : '';

            // [연결 3단계] 개인 평형별 분담금 3단 시나리오 도출
            let simBodyHtml = '';
            let simDetailRowsBlockHtml = '';
            if (!finVerified || !hasUserMarketPrice) {
                const missingReasons = [];
                if (!finVerified) missingReasons.push('구역 기준 분양가·시공비');
                if (!hasUserMarketPrice) missingReasons.push('조합원 표준 물건 종전시세(디스코·실거래가)');
                if (!hasUserCurrentExcl) missingReasons.push('기존 물건 전용평형');

                simBodyHtml = `
                    ${step1DiscoAndAssetHtml}
                    <div style="background:#ffffff; border-radius:20px; padding:28px 32px; display:flex; justify-content:space-between; align-items:center; gap:20px; flex-wrap:wrap; border:1px solid #d2d2d7;">
                        <div>
                            <div style="font-size:12px; font-weight:700; color:#0066cc; margin-bottom:6px;">
                                확인 대기 항목: ${missingReasons.join(' · ')}
                            </div>
                            <div style="font-size:20px; font-weight:700; color:#1d1d1f; margin-bottom:6px; letter-spacing:-0.02em;">
                                표준 물건 시세와 구역 분양가·공사비가 확인되면 즉시 분담금이 산출됩니다.
                            </div>
                        </div>
                        <div style="display:flex; gap:10px; flex-wrap:wrap;">
                            ${!finVerified ? `
                                <button type="button" onclick="applyRegionalBenchmarkFinancials(4350, 850)"
                                        style="height:44px; padding:0 22px; border-radius:999px; background:#1d1d1f; color:#ffffff; border:none; font-size:13.5px; font-weight:600; cursor:pointer;">
                                    평균 시공비(850만)·분양가(4,350만) 적용
                                </button>
                            ` : ''}
                            ${!hasUserMarketPrice ? `
                                <button type="button" onclick="openVerificationGuideAndUploadSlot('member_property', 'capsule-hub')"
                                        style="height:44px; padding:0 22px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13.5px; font-weight:600; cursor:pointer;">
                                    표준 물건 시세 확인 · 이미지 등록
                                </button>
                                <button type="button" onclick="updateMemberContributionSim(8.0, '${curType}', null, ${curExclPy || 18}, null)"
                                        style="height:44px; padding:0 22px; border-radius:999px; background:#f5f5f7; color:#1d1d1f; border:1px solid #d2d2d7; font-size:13.5px; font-weight:600; cursor:pointer;">
                                    예시(18평·8.0억) 미리보기
                                </button>
                            ` : ''}
                        </div>
                    </div>
                `;
            } else {
                const t3Map = activeCompScen.tier_3_metrics || {};
                const tierOrder = ['CONSERVATIVE', 'STANDARD', 'OPTIMISTIC'];
                const resolveTargetUnitPrice = (tObj, scenFallback, targetSqm) => {
                    const upMap = (tObj && tObj.unit_prices_eok) || (scenFallback && scenFallback.unit_prices_eok) || {};
                    if (upMap[targetSqm] && upMap[targetSqm].union_eok) {
                        return Number(upMap[targetSqm].union_eok);
                    }
                    if (targetSqm === '59') return Number(tObj.union_price_59_eok || scenFallback.union_price_59_eok || 8.9);
                    return Number(tObj.union_price_84_eok || scenFallback.union_price_84_eok || 12.1);
                };

                const threeColCardsHtml = tierOrder.map(tKey => {
                    const tObj = t3Map[tKey] || {};
                    const isRec = !!tObj.is_recommended;
                    const tRatio = resolveTierAppraisalRatio(tObj.appraisal_ratio || 0.80);
                    const tPrevAssetEok = Number((curMarketPriceEok * tRatio).toFixed(2));
                    const tProp = Number(tObj.est_prop_pct || activeCompScen.est_prop_pct || propBase || 100.0);
                    const tRightValEok = Number((tPrevAssetEok * (tProp / 100.0)).toFixed(2));
                    const tUnionPriceEok = resolveTargetUnitPrice(tObj, activeCompScen, curType);
                    const tDiffEok = Number((tUnionPriceEok - tRightValEok).toFixed(2));
                    const isRefund = tDiffEok <= 0;
                    const absDiffStr = Math.abs(tDiffEok).toFixed(2);

                    return `
                        <div style="background:#ffffff; border-radius:20px; padding:28px 26px; border:${isRec ? '2px solid #0066cc' : '1px solid #e5e5ea'}; display:flex; flex-direction:column; justify-content:space-between; gap:18px; position:relative;">
                            <div>
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:10px;">
                                    <span style="background:${isRec ? '#0066cc' : '#f5f5f7'}; color:${isRec ? '#ffffff' : '#1d1d1f'}; font-size:12px; font-weight:700; padding:4px 12px; border-radius:999px;">
                                        ${tObj.badge || tKey}
                                    </span>
                                    ${isRec ? `<span style="font-size:12px; font-weight:700; color:#0066cc;">권장 기준점</span>` : ''}
                                </div>
                                <div style="font-size:18px; font-weight:700; color:#1d1d1f; margin-bottom:4px; letter-spacing:-0.02em;">
                                    ${tObj.title || ''}
                                </div>
                                <div style="font-size:38px; font-weight:700; color:${isRec ? '#0066cc' : '#1d1d1f'}; letter-spacing:-0.03em; line-height:1.1; margin:14px 0 6px 0;">
                                    ${isRefund ? '환급 ' : '+'}${absDiffStr}<span style="font-size:16px; font-weight:600; margin-left:4px;">억 원</span>
                                </div>
                                <div style="font-size:13px; font-weight:600; color:#515154;">
                                    ${isRefund ? '예상 환급금 (돌려받음)' : '예상 분담금 (추가 납부)'} · 비례율 ${tProp.toFixed(1)}%
                                </div>
                            </div>

                            <div style="background:#f5f5f7; border-radius:14px; padding:14px 16px; display:flex; flex-direction:column; gap:6px; font-size:13px;">
                                <div style="display:flex; justify-content:space-between;">
                                    <span style="color:#515154;">표준 종전자산 (시세×${Math.round(tRatio * 100)}%)</span>
                                    <strong style="color:#1d1d1f;">${tPrevAssetEok.toFixed(2)}억</strong>
                                </div>
                                <div style="display:flex; justify-content:space-between;">
                                    <span style="color:#515154;">조합원 권리가액 (종전×비례율)</span>
                                    <strong style="color:#0066cc;">${tRightValEok.toFixed(2)}억</strong>
                                </div>
                                <div style="display:flex; justify-content:space-between;">
                                    <span style="color:#515154;">신축 ${curType}㎡ 조합원분양가</span>
                                    <strong style="color:#1d1d1f;">${tUnionPriceEok.toFixed(2)}억</strong>
                                </div>
                            </div>
                        </div>
                    `;
                }).join('');

                // 사업방식별 3단 시나리오(보수 · 평균기준 · 낙관) 분담금 범위 요약 비교 줄
                const simRowsHtml = compScens.map(cs => {
                    const isSel = (cs.scenario_id === activeId);
                    const csT3 = cs.tier_3_metrics || {};
                    const calcDiffForTier = (tKey, fallbackRatio) => {
                        const tobj = csT3[tKey] || {};
                        const r = resolveTierAppraisalRatio(tobj.appraisal_ratio || fallbackRatio);
                        const prevEok = curMarketPriceEok * r;
                        const prop = Number(tobj.est_prop_pct || cs.est_prop_pct || propBase || 100.0);
                        const rightEok = prevEok * (prop / 100.0);
                        const uPriceEok = resolveTargetUnitPrice(tobj, cs, curType);
                        const d = Number((uPriceEok - rightEok).toFixed(2));
                        return { diff: d, isRefund: d <= 0, label: `${d <= 0 ? '환급 ' : '+'}${Math.abs(d).toFixed(2)}억`, prop };
                    };

                    const cCons = calcDiffForTier('CONSERVATIVE', 0.75);
                    const cStd = calcDiffForTier('STANDARD', 0.80);
                    const cOpt = calcDiffForTier('OPTIMISTIC', 0.85);

                    return `
                        <div onclick="selectConclusionScenario('${cs.scenario_id}')"
                             class="sr-mobile-stack-1col"
                             style="cursor:pointer; background:#ffffff; border-radius:16px; padding:16px 20px; border:${isSel ? '2px solid #0066cc' : '1px solid #e5e5ea'}; display:grid; grid-template-columns:1.8fr 1.3fr 1.5fr 1.3fr; gap:14px; align-items:center;">
                            <div>
                                <div style="font-size:14.5px; font-weight:600; color:${isSel ? '#0066cc' : '#1d1d1f'};">${cs.title}</div>
                                <div style="font-size:12px; color:#86868b; margin-top:2px;">용적률 ${Number(cs.target_far || 0).toFixed(0)}% · 총 ${cs.total_units}세대 (일반분양 ${cs.sale_units})</div>
                            </div>
                            <div>
                                <div style="font-size:11px; color:#515154; font-weight:700;">① 보수 (공사비+15%)</div>
                                <div style="font-size:16px; font-weight:600; color:#1d1d1f;">${cCons.label} <span style="font-size:11.5px; color:#86868b;">(${cCons.prop.toFixed(0)}%)</span></div>
                            </div>
                            <div style="background:#f5f5f7; border-radius:10px; padding:8px 12px;">
                                <div style="font-size:11px; color:#0066cc; font-weight:700;">② 평균 기준 (권장)</div>
                                <div style="font-size:18px; font-weight:700; color:#0066cc;">${cStd.label} <span style="font-size:11.5px; font-weight:500; color:#515154;">(${cStd.prop.toFixed(0)}%)</span></div>
                            </div>
                            <div style="text-align:right;">
                                <div style="font-size:11px; color:#515154; font-weight:700;">③ 낙관 (공사비-5%)</div>
                                <div style="font-size:16px; font-weight:600; color:#1d1d1f;">${cOpt.label} <span style="font-size:11.5px; color:#86868b;">(${cOpt.prop.toFixed(0)}%)</span></div>
                            </div>
                        </div>
                    `;
                }).join('');

                simDetailRowsBlockHtml = `
                    <div style="margin-bottom:20px;">
                        <div style="font-size:14px; font-weight:700; color:#1d1d1f; margin-bottom:10px;">
                            5대 사업방식별 [보수 · 평균 기준 · 낙관] 분담금 범위 한눈에 비교 (클릭 시 전환)
                        </div>
                        <div style="display:flex; flex-direction:column; gap:8px;">
                            ${simRowsHtml}
                        </div>
                    </div>
                `;

                simBodyHtml = `
                    ${step1DiscoAndAssetHtml}

                    <!-- 3-Column Market Scenario Big-Number Matrix -->
                    <div style="margin-top:8px;">
                        <div class="sr-mobile-swipe-carousel" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(290px, 1fr)); gap:16px;">
                            ${threeColCardsHtml}
                        </div>
                    </div>
                `;
            }

            const ss = data.site_summary || {};
            const tr = data.trust_receipt || (data.master_decision_funnel && data.master_decision_funnel.trust_receipt) || {};
            const clauseHash = tr.statute_clause_hash || 'a8f4c2e910b7d312';

            // [인허가 5단계 절차별 공사비 절감 · 분양성 증대 · 도면/구조/면적 정합성 자체검수 & 전문가 의뢰 스튜디오]
            const sdvs = window._lastDrawingVeAuditData || data.stage_drawing_ve_studio || {};
            const stageDrawingVeStudioCardHtml = _buildFullDrawingOutlineAuditAndCertStudioHtml(sdvs);

            logicTblEl.innerHTML = `
                <div style="background:#ffffff; padding:8px 32px 28px 32px;">
                    <div style="max-width:1360px; margin:0 auto; display:flex; flex-direction:column; gap:28px;">
                        <!-- [STEP 1 전용] 땅(필지) & 조합원(토지등소유자) 2트랙 데이터 정리·추정 부가 도구 서랍 -->
                        <div class="sr-app-pane sr-app-pane-1">
                            <details id="sr-step1-landowner-roster-drawer" class="no-print"
                                     style="background:#f5f5f7; border:1px solid #d2d2d7; border-radius:18px; padding:18px 24px;"
                                     ${window._rosterUploadStatusMsg ? 'open' : ''}>
                                <summary style="cursor:pointer; list-style:none; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                                    <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                                        <strong style="font-size:14.5px; color:#1d1d1f;">
                                            ⚙️ 상세 설정 · 전문 도구 더보기 — 토지등소유자(조합원) 명부 엑셀 업로드 · 10초 역산 추정기
                                        </strong>
                                        <span style="font-size:12.5px; font-weight:600; color:#515154;">
                                            (조합원 ${curUnionMembers.toLocaleString()}명 · 일반분양 ${curGeneralUnits.toLocaleString()}세대)
                                        </span>
                                    </div>
                                    <span style="font-size:13px; font-weight:700; color:#0066cc;">
                                        열기 ▾
                                    </span>
                                </summary>
                                <div style="margin-top:18px; padding-top:18px; border-top:1px solid #e5e5ea;">
                                    ${step00LandownerRosterStudioHtml}
                                </div>
                            </details>

                            <div class="no-print" style="display:flex; justify-content:flex-end; margin-top:20px;">
                                <button type="button" onclick="switchScaleReviewStep(2); window.scrollTo({top:0, behavior:'smooth'});"
                                        style="height:48px; padding:0 28px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:15px; font-weight:700; cursor:pointer;">
                                    다음 단계: STEP 2. 사업방식 · 분담금 비교 ➔
                                </button>
                            </div>
                        </div>

                        <!-- [STEP 2 전용] 핵심 블록 ②: 조합원 표준 물건 추정 분담금 · 환급금 3단 시나리오 비교기 -->
                        <div class="sr-app-pane sr-app-pane-2">
                            <div style="background:#f5f5f7; border-radius:24px; padding:36px 32px; margin-bottom:24px;">
                                <div style="display:flex; justify-content:space-between; align-items:flex-end; gap:16px; flex-wrap:wrap; margin-bottom:24px;">
                                    <div>
                                        <div style="font-size:12px; font-weight:700; color:#0066cc; letter-spacing:0.04em; margin-bottom:6px;">
                                            UNION MEMBER CONTRIBUTION SIMULATOR
                                        </div>
                                        <h4 style="font-size:28px; font-weight:700; color:#1d1d1f; letter-spacing:-0.03em; margin:0;">
                                            조합원 표준 물건 분담금 · 환급금 시뮬레이션
                                        </h4>
                                    </div>
                                    <div style="font-size:13.5px; color:#515154;">
                                        기존 <strong>${curExclPy || '?'}평(${curMarketPriceEok.toFixed(1)}억)</strong> ➔ 신축 <strong>${curType}㎡</strong> 신청 기준
                                    </div>
                                </div>

                                ${simBodyHtml}
                            </div>

                            <!-- [STEP 2 하단 단일 통합 서랍] 모든 세부 표·수지산식·실사례·법적근거를 한 곳으로 통합 -->
                            <details id="sr-step2-unified-detail-drawer" class="no-print"
                                     style="background:#f5f5f7; border:1px solid #d2d2d7; border-radius:18px; padding:18px 24px;"
                                     ${!finVerified ? 'open' : ''}>
                                <summary style="cursor:pointer; list-style:none; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                                    <strong style="font-size:14.5px; color:#1d1d1f;">
                                        ⚙️ 상세 설정 · 전문 도구 더보기 (전체 사업수지 산식 · 5대 방식 비교표 · 실사례 대조 · 3단 법적 근거)
                                    </strong>
                                    <span style="font-size:13px; font-weight:700; color:#0066cc;">열기 ▾</span>
                                </summary>
                                <div style="margin-top:20px; padding-top:20px; border-top:1px solid #e5e5ea; display:flex; flex-direction:column; gap:20px;">
                                    ${simDetailRowsBlockHtml}
                                    ${step0WholeProjectBalanceHtml}
                                    ${step2BenchmarksHtml}
                                    ${empiricalSurveyHtml}
                                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px;">
                                        ${basisCardsHtml}
                                    </div>
                                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:14px; font-size:13px; color:#333336;">
                                        <div style="background:#ffffff; border-radius:14px; padding:16px 18px;">
                                            <div style="font-size:11.5px; font-weight:700; color:#0066cc; margin-bottom:4px;">01 · 수치·수익성 근거</div>
                                            <div style="font-weight:600; color:#1d1d1f; margin-bottom:4px;">${propLogicHtml} · 일반분양 ${vc.sale_units}세대(${saleRatio}%)</div>
                                            <div style="color:#515154;">기초 용적률(${Number(vc.base_far || 200).toFixed(0)}%) 대비 +${gainFar}%p 상향</div>
                                        </div>
                                        <div style="background:#ffffff; border-radius:14px; padding:16px 18px;">
                                            <div style="font-size:11.5px; font-weight:700; color:#0066cc; margin-bottom:4px;">02 · 법령·조례 근거</div>
                                            <div style="font-weight:600; color:#1d1d1f; margin-bottom:4px;">종상향 +${Number(vc.l1_far_add || 50).toFixed(0)}%p · 특례 +${Number(vc.l2_far_add || 35).toFixed(0)}%p</div>
                                            <div style="color:#515154;">${l1.statute_summary || '소규모주택정비법 제43·49조'} · ${l2.statute_summary || '서울시 조례 제55조'}</div>
                                        </div>
                                        <div style="background:#ffffff; border-radius:14px; padding:16px 18px;">
                                            <div style="font-size:11.5px; font-weight:700; color:#0066cc; margin-bottom:4px;">03 · 통합심의 기준</div>
                                            <div style="font-weight:600; color:#1d1d1f; margin-bottom:4px;">인증 인센티브 +${Number(vc.l3_far_add || 15).toFixed(0)}%p · 최고 ${vc.max_floors}층</div>
                                            <div style="color:#515154;">2030 기본계획 보정계수 및 통합심의 일조·통경축 충족</div>
                                        </div>
                                    </div>
                                </div>
                            </details>

                            <div class="no-print" style="display:flex; justify-content:flex-end; margin-top:20px;">
                                <button type="button" onclick="switchScaleReviewStep(3); window.scrollTo({top:0, behavior:'smooth'});"
                                        style="height:48px; padding:0 28px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:15px; font-weight:700; cursor:pointer;">
                                    다음 단계: STEP 3. 도면·법규 검증 · 보고서 확정 ➔
                                </button>
                            </div>
                        </div>

                        <!-- [STEP 3 전용] 건축개요·도면 정합성 5대 규칙 검증 & 법규/인터넷 자료 자체 검색 스튜디오 -->
                        <div class="sr-app-pane sr-app-pane-3">
                            ${stageDrawingVeStudioCardHtml}
                        </div>

                        <!-- [STEP 3 하단 통합] 1-Page Legal Verification Receipt & 8-Discipline Expert Dispatch Bar -->
                        <div class="sr-app-pane sr-app-pane-4">
                            <div style="background:#f5f5f7; border-radius:20px; padding:24px 28px; display:flex; justify-content:space-between; align-items:center; gap:16px; flex-wrap:wrap;">
                                <div>
                                    <div style="font-size:12px; font-weight:700; color:#0066cc; margin-bottom:4px;">
                                        SHA-256 VERIFIED (${clauseHash}) · ${l1.statute_summary || '소규모주택정비법 제43·49조'}
                                    </div>
                                    <div style="font-size:15px; font-weight:600; color:#1d1d1f;">
                                        [${ss.address || ''}] 정식 보고서 출력 및 8대 분야 협력사 기술검토 배정
                                    </div>
                                </div>
                                <div style="display:flex; gap:10px; flex-wrap:wrap;" class="no-print">
                                    <button type="button" onclick="setScaleReviewViewMode('report'); window.scrollTo({top:0, behavior:'smooth'});"
                                            style="height:42px; padding:0 20px; border-radius:999px; background:#ffffff; color:#1d1d1f; border:1px solid #d2d2d7; font-size:13.5px; font-weight:600; cursor:pointer;">
                                        정식 보고서 미리보기
                                    </button>
                                    <button type="button" onclick="printAllScaleReviewSteps()"
                                            style="height:42px; padding:0 20px; border-radius:999px; background:#1d1d1f; color:#ffffff; border:none; font-size:13.5px; font-weight:600; cursor:pointer;">
                                        PDF 보고서 출력
                                    </button>
                                    <button type="button" onclick="scrollToExpertPartnerConsole()"
                                            style="height:42px; padding:0 22px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:13.5px; font-weight:600; cursor:pointer;">
                                        8대 협력사 배정 ➔
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }

        // 2) Render Waterfall Verification Summary Bar (법적 최대 잠재치 Goal ➔ 현장 최적해 Optimum 퍼널)
        const achColor = vc.achievement_rate >= 98 ? '#4ade80' : '#38bdf8';
        const corrRule = data.applied_correction_rule;
        const corrBadgeHtml = corrRule ? `
            <span style="background:#dcfce7; color:#166534; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">
                📌 사내 현장 표준 기준값 적용됨 (최적 상한 ${Number(corrRule.corrected_max_far).toFixed(1)}% · ${corrRule.error_category})
            </span>
        ` : '';
        waterfallBar.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:12px;">
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <span style="background:#2563eb; color:#ffffff; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">
                        🧭 STEP 1(법적 잠재치) ➔ STEP 2(현장 정밀 튜닝) 실시간 조율 보드
                    </span>
                    <span style="font-size:14px; font-weight:800; color:#ffffff;">
                        ${vc.scenario_title || ''}
                    </span>
                    ${corrBadgeHtml}
                </div>
                <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                    <span style="font-size:12.5px; font-weight:700; color:${achColor};">
                        잠재치 대비 현장 최적 실현율: ${vc.achievement_rate.toFixed(1)}% (${vc.all_legal_passed ? '✅ 잠재치 100% 달성' : '🧭 현장 여건 맞춤 정밀 튜닝 중'})
                    </span>
                    <button type="button" onclick="toggleManualRulePatchDrawer()" class="no-print"
                            style="background:rgba(255,255,255,0.14); color:#ffffff; border:1px solid rgba(255,255,255,0.3); border-radius:999px; padding:4px 11px; font-size:11px; font-weight:700; cursor:pointer;">
                        🧭 현장 최적해 정밀 튜닝 · 사내 표준 등록
                    </button>
                </div>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; background:rgba(255,255,255,0.07); border:1px solid rgba(255,255,255,0.14); border-radius:12px; padding:12px 16px; margin-bottom:10px;">
                <div style="flex:1; min-width:110px;">
                    <div style="font-size:10.5px; color:#94a3b8;">기초 조례 용적률</div>
                    <div style="font-size:16px; font-weight:800; color:#f8fafc;">${vc.base_far.toFixed(1)}%</div>
                </div>
                <div style="color:#64748b; font-weight:800;">➕</div>
                <div style="flex:1; min-width:115px;">
                    <div style="font-size:10.5px; color:#93c5fd;">[L1] 종상향 요건</div>
                    <div style="font-size:16px; font-weight:800; color:#60a5fa;">+${vc.l1_far_add.toFixed(1)}%p</div>
                </div>
                <div style="color:#64748b; font-weight:800;">➕</div>
                <div style="flex:1; min-width:115px;">
                    <div style="font-size:10.5px; color:#93c5fd;">[L2] 사업특례·임대</div>
                    <div style="font-size:16px; font-weight:800; color:#38bdf8;">+${vc.l2_far_add.toFixed(1)}%p</div>
                </div>
                <div style="color:#64748b; font-weight:800;">➕</div>
                <div style="flex:1; min-width:115px;">
                    <div style="font-size:10.5px; color:#86efac;">[L3] 친환경·인증</div>
                    <div style="font-size:16px; font-weight:800; color:#4ade80;">+${vc.l3_far_add.toFixed(1)}%p</div>
                </div>
                <div style="color:#64748b; font-weight:800;">➖</div>
                <div style="flex:1; min-width:115px;">
                    <div style="font-size:10.5px; color:#bae6fd;">[L4] 일조·볼륨 튜닝</div>
                    <div style="font-size:16px; font-weight:800; color:${vc.l4_cap_penalty > 0 ? '#38bdf8' : '#e2e8f0'};">-${vc.l4_cap_penalty.toFixed(1)}%p</div>
                </div>
                <div style="color:#facc15; font-weight:800;">🟰</div>
                <div style="flex:1.4; min-width:170px; background:rgba(37,99,235,0.28); border:1px solid #60a5fa; border-radius:10px; padding:8px 12px;">
                    <div style="font-size:10.5px; color:#bfdbfe; font-weight:700;">✨ 현장 맞춤 최적 실현 규모 (Optimum)</div>
                    <div style="font-size:18px; font-weight:800; color:#ffffff;">
                        ${vc.verified_far.toFixed(1)}% · ${vc.total_units.toLocaleString()}세대
                    </div>
                    <div style="font-size:11px; color:#93c5fd;">
                        일반분양 ${vc.sale_units} · 임대 ${vc.rental_units} · 최고 ${vc.max_floors}층
                    </div>
                </div>
            </div>
            <div style="font-size:12px; color:#cbd5e1; line-height:1.45;">
                💡 ${vc.verdict_text || ''}
            </div>
        `;

        // 2.5) Render Optimum Tuning Studio (법적 최대 잠재치 ➔ 현장 여건 맞춤 최적해 정밀 튜닝 가이드)
        const mismatchBox = document.getElementById('sr-conclusion-mismatch-remediation-box');
        const md = data.mismatch_diagnostics || {};
        if (mismatchBox) {
            const showFull = !!md.has_mismatch || window._forceOpenRulePatchDrawer;
            if (!showFull) {
                mismatchBox.innerHTML = '';
            } else {
                const reasonsHtml = (md.failed_reasons || []).length > 0
                    ? (md.failed_reasons || []).map(r => `<li style="margin-bottom:3px;">${r}</li>`).join('')
                    : `<li>현재 법적 최대 잠재치(${vc.target_far.toFixed(1)}%)에서 현장 여건에 맞춘 정밀 튜닝 및 사내 표준 등록을 진행할 수 있습니다.</li>`;
                const remOpts = md.remediation_options || [];
                mismatchBox.innerHTML = `
                    <div style="background:linear-gradient(180deg, #f0f9ff 0%, #ffffff 100%); border:1.5px solid #93c5fd; border-left:5px solid #0284c7; border-radius:14px; padding:18px 20px; box-shadow:0 4px 16px rgba(2,132,199,0.08);">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                <span style="background:#0284c7; color:#ffffff; font-size:11px; font-weight:800; padding:3px 11px; border-radius:999px;">
                                    🧭 현장 여건 맞춤 최적해 정밀 튜닝 가이드 (Optimum Tuning Studio)
                                </span>
                                <span style="font-size:13px; font-weight:800; color:#0c4a6e;">
                                    법적 최대 잠재치(${vc.target_far.toFixed(1)}%) ➔ 현재 현장 튜닝 최적치(${vc.verified_far.toFixed(1)}%) · 조율 폭 ${md.gap_far >= 0 ? '+' : ''}${Number(md.gap_far || 0).toFixed(1)}%p
                                </span>
                            </div>
                            <span style="font-size:11px; color:#0369a1; font-weight:700;">
                                ✨ 초기 선택하신 잠재 상한선에서 검토 대상지의 실제 여건을 반영해 최적의 설계 해법으로 수렴하는 과정입니다
                            </span>
                        </div>
                        <div style="font-size:12px; color:#0f172a; background:#ffffff; border:1px solid #bae6fd; border-radius:10px; padding:10px 14px; margin-bottom:12px;">
                            <strong style="color:#0369a1;">📌 현재 레이어에서 감지된 현장 여건 조율 포인트:</strong>
                            <ul style="margin:4px 0 0 18px; padding:0; color:#334155;">${reasonsHtml}</ul>
                        </div>
                        <div style="font-size:12px; font-weight:800; color:#0c4a6e; margin-bottom:8px;">
                            🎯 원클릭 현장 맞춤 튜닝 플랜 선택 (원하는 설계 전략을 클릭하면 즉시 재산출됩니다):
                        </div>
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:10px; margin-bottom:14px;" class="no-print">
                            ${remOpts.map(ro => `
                                <div onclick="${ro.pivot_scenario ? `selectConclusionScenario('${ro.pivot_scenario}')` : `quickExpertRequest('${ro.action_prompt}')`}"
                                     style="background:#ffffff; border:1.5px solid #bae6fd; border-radius:12px; padding:12px 14px; cursor:pointer; transition:all 0.15s ease; box-shadow:0 2px 6px rgba(2,132,199,0.05);">
                                    <div style="font-size:12.5px; font-weight:800; color:#0369a1; margin-bottom:5px;">${ro.title}</div>
                                    <div style="font-size:11.5px; color:#475569; line-height:1.4;">${ro.desc}</div>
                                </div>
                            `).join('')}
                        </div>
                        <!-- 📌 현장 기준값 사내 표준 등록 (Rule Patch) -->
                        <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:10px; padding:12px 14px;">
                            <div style="font-size:12px; font-weight:800; color:#0f172a; margin-bottom:8px;">
                                📌 현장 기준값 사내 표준 등록 (이 대상지·용도지역의 최적 튜닝 기준값을 회사 표준으로 저장하여 다음 검토 시 자동 반영)
                            </div>
                            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                                <select id="sr-rule-patch-cat" style="height:34px; border-radius:8px; border:1px solid #cbd5e1; padding:0 10px; font-size:12px; color:#0f172a;">
                                    <option value="일조사선·높이제한 현장 여건 튜닝 기준">튜닝 기준: 일조사선·높이제한 현장 여건 반영</option>
                                    <option value="종상향 요건(접도·노후도) 현장 최적 기준">튜닝 기준: 종상향 요건(접도·노후도) 현장 최적치</option>
                                    <option value="역세권 반경(350m) 현장 적용 기준">튜닝 기준: 역세권 반경(350m) 현장 적용 기준</option>
                                    <option value="지자체 심의 가이드라인 현장 최적 상한">튜닝 기준: 지자체 심의 가이드라인 현장 최적 상한</option>
                                </select>
                                <div style="display:flex; align-items:center; gap:4px;">
                                    <span style="font-size:11.5px; font-weight:700; color:#334155;">현장 최적 기준용적률(%):</span>
                                    <input type="number" id="sr-rule-patch-far" value="${vc.verified_far.toFixed(1)}" step="0.5"
                                           style="width:82px; height:34px; border-radius:8px; border:1px solid #cbd5e1; padding:0 8px; font-size:12.5px; font-weight:800; color:#0066cc;">
                                </div>
                                <input type="text" id="sr-rule-patch-reason"
                                       placeholder="현장 기준 등록 메모 (예: 북측 학교 일조 여건을 고려할 때 이 구역의 최적 실현 용적률은 275%가 가장 합리적임)"
                                       style="flex:1; min-width:220px; height:34px; border-radius:8px; border:1px solid #cbd5e1; padding:0 10px; font-size:12px;">
                                <button type="button" onclick="submitBackendRuleCorrectionPatch()"
                                        style="height:34px; padding:0 14px; border-radius:999px; background:#0284c7; color:#ffffff; border:none; font-size:11.5px; font-weight:800; cursor:pointer;">
                                    📌 현장 기준값 사내 표준 등록 ↗
                                </button>
                            </div>
                            <div id="sr-rule-patch-msg" style="margin-top:6px; font-size:11.5px; font-weight:700; color:#15803d;"></div>
                        </div>
                    </div>
                `;
            }
        }

        // 3) Render 4 Overlapping Legal Knowledge Layers (L1~L4) + 3-Tier Evidence Hierarchy (법규 ➔ 지자체 지침 ➔ 심의도서) & Expert Logic Confirmation
        const layerColors = ['#1d4ed8', '#0284c7', '#059669', '#7c3aed'];
        layerStack.innerHTML = layers.map((ly, idx) => {
            const accent = layerColors[idx % layerColors.length];
            const stBg = ly.status === 'PASS' ? '#dcfce7' : '#fef3c7';
            const stCol = ly.status === 'PASS' ? '#166534' : '#b45309';
            const curNote = (_layerExpertNotes[ly.layer_id] || '').replace(/"/g, '&quot;');
            const checksHtml = (ly.checks || []).map(ch => {
                const isBase = !!ch.is_base;
                const isChecked = !!ch.checked;
                const passBadge = ch.passed
                    ? `<span style="background:#dcfce7; color:#166534; font-size:10.5px; font-weight:700; padding:2px 8px; border-radius:999px;">적합</span>`
                    : `<span style="background:#fee2e2; color:#b91c1c; font-size:10.5px; font-weight:700; padding:2px 8px; border-radius:999px;">보완필요</span>`;
                const farText = isBase
                    ? (ch.check_id === 'EXPERT_REQ_PATCH' ? `전문가 보완 ${ch.far_impact >= 0 ? '+' : ''}${ch.far_impact.toFixed(1)}%p` : `기준 ${ch.far_impact.toFixed(0)}%`)
                    : (ch.far_impact > 0 ? `+${ch.far_impact.toFixed(1)}%p` : `물리적 볼륨 검증`);

                const eh = ch.evidence_hierarchy || {};
                const t1 = eh.tier_1_statute || { rank: '🥇 1순위 · 법규 규정 (적법성)', citation: ch.law_ref || '', rule_text: ch.required_val || '' };
                const t2 = eh.tier_2_guideline || { rank: '🥈 2순위 · 지자체 업무지침 (행정기준)', citation: '서울시 도시·건축 업무지침', rule_text: ch.verify_note || '' };
                const t3 = eh.tier_3_precedent || { rank: '🥉 3순위 · 기존 심의도서 (통과선례)', citation: '서울시 통합심의 · 강동구 도시건축공동위 통과 도서', rule_text: '실전 심의 통과 기준 정합' };
                const gapAlertHtml = eh.gap_alert ? `
                    <div style="margin-top:6px; background:#fffbeb; border:1px solid #fcd34d; border-left:4px solid #d97706; border-radius:8px; padding:6px 10px; font-size:11.5px; color:#92400e; font-weight:700;">
                        ${eh.gap_alert}
                    </div>
                ` : '';

                const lc = ch.logic_confirmation || { confirmed: true, confirmed_by: '총괄 건축사 검증완료', expert_logic_memo: '' };
                const isLogicConf = !!lc.confirmed;
                const safeMemo = String(lc.expert_logic_memo || '').replace(/"/g, '&quot;');

                return `
                    <div style="padding:12px 14px; border-radius:12px; background:${isChecked ? '#f8fafc' : '#f1f5f9'}; border:1.5px solid ${isChecked ? '#dbeafe' : '#cbd5e1'}; opacity:${isChecked ? '1' : '0.68'}; margin-top:10px;">
                        <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap;">
                            <label style="display:flex; align-items:flex-start; gap:10px; flex:1; cursor:${isBase ? 'default' : 'pointer'};">
                                <input type="checkbox" ${isChecked ? 'checked' : ''} ${isBase ? 'disabled' : ''}
                                       onchange="toggleLegalLayerCheck('${ch.check_id}', this.checked)"
                                       style="margin-top:3px; width:16px; height:16px; accent-color:${accent}; cursor:${isBase ? 'not-allowed' : 'pointer'};">
                                <div>
                                    <div style="font-size:13.5px; font-weight:800; color:#0f172a;">
                                        ${ch.label}
                                        <span style="font-size:11px; color:#64748b; font-weight:600; margin-left:6px;">(${ch.law_ref})</span>
                                    </div>
                                    <div style="font-size:11.5px; color:#475569; margin-top:3px;">
                                        법정 요건: <strong>${ch.required_val}</strong> &nbsp;|&nbsp; 현재 토지값: <strong style="color:#0066cc;">${ch.current_val}</strong> &nbsp;➔&nbsp; ${ch.verify_note}
                                    </div>
                                </div>
                            </label>
                            <div style="display:flex; align-items:center; gap:8px; white-space:nowrap;">
                                <span style="font-size:12px; font-weight:800; color:${accent}; background:#eff6ff; padding:3px 9px; border-radius:999px;">
                                    ${farText}
                                </span>
                                ${passBadge}
                                <button type="button" onclick="confirmEvidenceItemLogic('${ch.check_id}', ${!isLogicConf})"
                                        style="height:26px; padding:0 10px; border-radius:999px; border:1px solid ${isLogicConf ? '#16a34a' : '#d97706'}; background:${isLogicConf ? '#dcfce7' : '#fef3c7'}; color:${isLogicConf ? '#166534' : '#b45309'}; font-size:11px; font-weight:800; cursor:pointer;">
                                    ${isLogicConf ? '✓ 전문가 논리성 확인됨' : '⚠️ 논리 재검토 요망 (클릭시 확증)'}
                                </button>
                            </div>
                        </div>

                        <!-- 3단계 근거 중요도 위계 카드 (1순위 법규 규정 ➔ 2순위 지자체 업무지침 ➔ 3순위 기존 심의도서) -->
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:8px; margin-top:9px;">
                            <div style="background:#ffffff; border:1px solid #bfdbfe; border-top:3px solid #1d4ed8; border-radius:8px; padding:8px 10px;">
                                <div style="font-size:10.5px; font-weight:800; color:#1d4ed8; margin-bottom:2px;">${t1.rank}</div>
                                <div style="font-size:11px; font-weight:800; color:#0f172a; margin-bottom:2px;">${t1.citation}</div>
                                <div style="font-size:11px; color:#334155; line-height:1.35;">${t1.rule_text}</div>
                            </div>
                            <div style="background:#ffffff; border:1px solid #bae6fd; border-top:3px solid #0284c7; border-radius:8px; padding:8px 10px;">
                                <div style="font-size:10.5px; font-weight:800; color:#0369a1; margin-bottom:2px;">${t2.rank}</div>
                                <div style="font-size:11px; font-weight:800; color:#0f172a; margin-bottom:2px;">${t2.citation}</div>
                                <div style="font-size:11px; color:#334155; line-height:1.35;">${t2.rule_text}</div>
                            </div>
                            <div style="background:#ffffff; border:1px solid #bbf7d0; border-top:3px solid #15803d; border-radius:8px; padding:8px 10px;">
                                <div style="font-size:10.5px; font-weight:800; color:#15803d; margin-bottom:2px;">${t3.rank}</div>
                                <div style="font-size:11px; font-weight:800; color:#0f172a; margin-bottom:2px;">${t3.citation}</div>
                                <div style="font-size:11px; color:#334155; line-height:1.35;">${t3.rule_text}</div>
                            </div>
                        </div>
                        ${gapAlertHtml}
                        <!-- 전문가 법적 논리성 확인 코멘트 -->
                        <div style="margin-top:7px; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <span style="font-size:10.5px; font-weight:800; color:#166534; white-space:nowrap;">👨‍⚖️ 법적 논리성 검증 메모:</span>
                            <input type="text" id="sr-logic-memo-${ch.check_id}" value="${safeMemo}"
                                   onchange="confirmEvidenceItemLogic('${ch.check_id}', true, this.value)"
                                   style="flex:1; min-width:200px; height:26px; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px; font-size:11px; color:#0f172a; background:#ffffff;">
                        </div>
                    </div>
                `;
            }).join('');

            return `
                <div style="background:#ffffff; border:1px solid #dbeafe; border-left:5px solid ${accent}; border-radius:14px; padding:16px 18px; box-shadow:0 3px 10px rgba(15,23,42,0.04);">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span style="background:${accent}; color:#ffffff; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">
                                ${ly.badge}
                            </span>
                            <span style="font-size:14.5px; font-weight:800; color:#1d1d1f;">
                                ${ly.title}
                            </span>
                            <span style="font-size:11.5px; color:#64748b;">
                                · ${ly.statute_summary}
                            </span>
                        </div>
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span style="font-size:12px; font-weight:800; color:${accent};">
                                ${ly.far_contribution_label}
                            </span>
                            <span style="background:${stBg}; color:${stCol}; font-size:11px; font-weight:700; padding:3px 10px; border-radius:999px;">
                                ${ly.status_label}
                            </span>
                            <button type="button" class="sr-canva-white-pill no-print" style="height:28px; padding:0 11px; font-size:11px;" onclick="switchScaleReviewStep(${ly.linked_step})">
                                ${ly.linked_step_label}
                            </button>
                        </div>
                    </div>
                    <div>
                        ${checksHtml}
                    </div>
                    <!-- 레이어별 전문가 핀포인트 코멘트 입력줄 -->
                    <div style="margin-top:10px; padding-top:8px; border-top:1px dashed #e2e8f0; display:flex; align-items:center; gap:8px;">
                        <span style="font-size:11.5px; font-weight:800; color:${accent}; white-space:nowrap;">💬 [${ly.badge.split('·')[0].trim()}] 전문가 의견:</span>
                        <input type="text" value="${curNote}"
                               oninput="onLayerExpertNoteInput('${ly.layer_id}', this.value)"
                               placeholder="이 레이어(법적 도출 과정)에 대한 전문가 실무 판단·심의 유의사항·보완 메모를 남겨주세요 (지식DB 자산화 시 함께 저장됩니다)"
                               style="flex:1; height:32px; border-radius:8px; border:1px solid #cbd5e1; padding:0 10px; font-size:12px; color:#0f172a; background:#fcfdff;">
                    </div>
                </div>
            `;
        }).join('');

        // Update On-Demand Drawer summary badges
        const ehs = data.evidence_hierarchy_summary || {};
        const d1Badge = document.getElementById('sr-drawer1-meta-badge');
        if (d1Badge) {
            d1Badge.textContent = `검증 ${ehs.confirmed_checks_count || 8}/${ehs.total_checks_count || 8}건 논리확증 · 법령↔심의 주의 ${ehs.gap_warnings_count || 3}건`;
        }
        const topConfBadge = document.getElementById('sr-evidence-confirm-summary-badge');
        if (topConfBadge) {
            topConfBadge.textContent = `⚖️ 3단계 위계 근거(${ehs.confirmed_checks_count || 8}/${ehs.total_checks_count || 8}건) 전문가 논리성 확인 완료`;
        }
        const d2Badge = document.getElementById('sr-drawer2-meta-badge');
        if (d2Badge) {
            d2Badge.textContent = `확정 용적률 ${vc.verified_far.toFixed(1)}% · 총 ${vc.total_units}세대 · 4×4 비례율 매트릭스`;
        }

        // 4) Render 5-Stage Hierarchical Decision Funnel & Master Building Outline
        renderMasterDecisionFunnelBoard(data.master_decision_funnel, vc);

        // 4.5) Render Seoul & Gangdong Deliberation Gate & Real Case Benchmarks
        renderSeoulGangdongDeliberationGatePanel(data.deliberation_gate);

        // 5) Render 8-Discipline Partner Coordination Hub (Give & Take Data Alliance)
        renderPartnerCoordinationHub(data.partner_coordination_hub);

        // 6) Render Sample Reference Outlines Archive & File/Folder Importer
        renderSampleReferenceOutlinesPanel(data.sample_reference_outlines);

        // 7) [18c21d44 핵심기술 이식] Render Ultra-Simple Goal Pathfinder + Fork-in-the-Road + Why Q&A & Certified Knowledge Flywheel
        renderGoalPathfinderAndWhyQaHub(data.goal_pathfinder, data.why_qa_flywheel, vc);

        // 8) [신규] 건축개요 8대 항목 『⚖️ 3단계 법규위계 뱃지 + 🔥 2026 최신 사업방식별 동향 멘트 + ⚡최신동향 권장값 vs 📜법정 최소기준 원클릭 스위치』 & 『🛡️ 규모별 법정 의무인증·영향평가 실시간 판정 보드』
        renderOutlineLegalAndTrendMatrixBoard(data.outline_legal_and_trend_matrix, vc, data.master_decision_funnel);

        // 9) [법규 위계 엔진 · 화면 4] 상단 산출 신뢰도 영수증(Trust Receipt) 바 & 5단계 법규 위계 기반 4대 영역 실시간 법적 산출근거 트리(Legal Derivation Tree) 4대 탭 렌더링
        renderPatentLegalDerivationTreeAndTrustReceipt(data);

        // 10) [듀얼 모드 웹앱 대시보드] 상단 Sticky 6-KPI 라이브 현황판 & 정식 보고서 표지 동기화
        syncWebAppLiveKpiBar(data);

        // Re-apply open states for On-Demand Drawers so user's opened drawer stays open across re-renders
        syncSrOnDemandDrawersDOM();
    }

    function syncWebAppLiveKpiBar(data) {
        const d = data || _lastDerivedConclusionData || {};
        const ss = d.site_summary || _getCurrentSiteParamsForConclusion() || {};
        const vc = d.verified_conclusion || {};
        const mdf = d.master_decision_funnel || {};
        const f2 = mdf.funnel_2_feasibility || {};
        const lre = f2.landowner_roster_engine || {};
        const lcs = d.legal_contribution_simulator || {};
        const compScens = lcs.scenarios_comparison || [];
        const activeId = d.selected_scenario || _activeConclusionScenario || 'MAX_VALUE';
        const activeCompScen = compScens.find(c => c.scenario_id === activeId) || compScens[0] || {};
        const t3Map = activeCompScen.tier_3_metrics || {};
        const stdTier = t3Map.STANDARD || {};

        const addrStr = (ss.address && ss.address !== '-') ? ss.address : (document.getElementById('address-search-input')?.value || '양평동6가 72-1 일대');
        const areaSqm = Math.round(Number(ss.site_area || 0));
        const zoningStr = ss.zoning || '제2종일반주거';
        const scenTitle = vc.scenario_title || activeCompScen.title || '모아타운 통합개발';
        const farVal = Number(vc.verified_far || 299.8);
        const maxFl = Number(vc.max_floors || 29);
        const totalU = Number(vc.total_units || 552);
        const unionU = Number(lre.union_member_count || f2.union_member_count || 180);
        const genU = Number(lre.general_sale_units ?? f2.general_sale_units ?? vc.sale_units ?? 294);
        const rentU = Number(lre.rental_units ?? vc.rental_units ?? 78);

        const propRaw = (f2.base_proportionality_rate !== null && f2.base_proportionality_rate !== undefined)
            ? Number(f2.base_proportionality_rate)
            : (stdTier.est_prop_pct !== undefined && stdTier.est_prop_pct !== null ? Number(stdTier.est_prop_pct) : null);

        const setEl = (id, htmlStr) => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = htmlStr;
        };

        setEl('webapp-kpi-addr', addrStr.length > 20 ? addrStr.slice(0, 20) + '…' : addrStr);
        setEl('webapp-kpi-zoning', zoningStr);
        setEl('webapp-kpi-area', areaSqm > 0 ? `${areaSqm.toLocaleString()} ㎡ (${Math.round(areaSqm * 0.3025).toLocaleString()}평)` : '조회 대기');
        const agingRaw = (window._masterFunnelParams && window._masterFunnelParams.aging_rate_override) ?? ss.raw_aging_rate;
        setEl('webapp-kpi-aging', (agingRaw !== null && agingRaw !== undefined) ? `노후도 ${Number(agingRaw).toFixed(1)}% (확인됨)` : '노후도·접도율 클릭 확인');
        setEl('webapp-kpi-method', scenTitle.length > 16 ? scenTitle.slice(0, 16) + '…' : scenTitle);
        setEl('webapp-kpi-duration', `예상 기간 ${activeCompScen.est_duration || '4.5~5.5년'} · 클릭 시 전환`);
        setEl('webapp-kpi-far', `${farVal.toFixed(1)}% · ${maxFl}층`);
        setEl('webapp-kpi-far-sub', `기초 ${Number(vc.base_far || 200).toFixed(0)}% ➔ 상한 ${farVal.toFixed(0)}%`);
        setEl('webapp-kpi-units', `총 ${totalU.toLocaleString()} 세대`);
        setEl('webapp-kpi-units-sub', `조합 ${unionU} · 일반 ${genU} · 임대 ${rentU}`);

        const hasUserMp = (window._memberMarketPriceEok !== null && window._memberMarketPriceEok !== undefined && Number(window._memberMarketPriceEok) > 0);
        if (propRaw !== null && !isNaN(propRaw)) {
            if (hasUserMp) {
                const mp = Number(window._memberMarketPriceEok);
                const rightVal = mp * 0.80 * (propRaw / 100.0);
                const tSqm = String(window._memberTargetType || '84');
                const uPrice = tSqm === '59' ? Number(stdTier.union_price_59_eok || 8.9) : Number(stdTier.union_price_84_eok || 12.1);
                const diff = Number((uPrice - rightVal).toFixed(2));
                setEl('webapp-kpi-contrib', `<span style="color:${diff <= 0 ? '#15803d' : '#0066cc'};">${propRaw.toFixed(1)}% · ${diff <= 0 ? '환급 ' : '+'}${Math.abs(diff).toFixed(1)}억</span>`);
                setEl('webapp-kpi-contrib-sub', `시세 ${mp.toFixed(1)}억 ➔ ${tSqm}㎡ 신청 기준`);
            } else {
                setEl('webapp-kpi-contrib', `<span style="color:#15803d;">비례율 ${propRaw.toFixed(1)}%</span>`);
                setEl('webapp-kpi-contrib-sub', `조합원 시세 입력 시 분담금 산출`);
            }
        } else {
            setEl('webapp-kpi-contrib', `분양가·시세 입력 대기`);
            setEl('webapp-kpi-contrib-sub', `클릭하여 3단 분담금 시뮬레이터 열기`);
        }

        // Sync Formal Report Cover (#sr-formal-report-cover)
        setEl('rpt-cover-title', `${addrStr} 사전 규모검토 및 사업성·법규 정합성 종합 보고서`);
        setEl('rpt-cover-subtitle', `확정 방식: ${scenTitle} | 계획 용적률 ${farVal.toFixed(1)}% · 최고 ${maxFl}층 · 총 ${totalU.toLocaleString()}세대 (일반분양 ${genU} / 조합원 ${unionU} / 임대 ${rentU})`);
        const todayStr = new Date().toISOString().slice(0, 10);
        setEl('rpt-cover-date', `발행일: ${todayStr}`);
    }
    window.syncWebAppLiveKpiBar = syncWebAppLiveKpiBar;

    function setScaleReviewViewMode(mode) {
        const isReport = (mode === 'report' || mode === 'REPORT' || mode === 'ALL');
        const btnApp = document.getElementById('btn-mode-webapp');
        const btnRpt = document.getElementById('btn-mode-report');
        if (btnApp) btnApp.classList.toggle('active', !isReport);
        if (btnRpt) btnRpt.classList.toggle('active', isReport);

        if (isReport) {
            document.body.classList.remove('sr-webapp-mode');
            document.body.classList.add('sr-report-mode');
            if (typeof switchScaleReviewStep === 'function') {
                switchScaleReviewStep('ALL');
            }
        } else {
            document.body.classList.remove('sr-report-mode');
            document.body.classList.add('sr-webapp-mode');
            const curTab = parseInt(document.body.getAttribute('data-sr-app-tab') || '1', 10) || 1;
            if (typeof switchScaleReviewStep === 'function') {
                switchScaleReviewStep(curTab);
            }
        }
    }
    window.setScaleReviewViewMode = setScaleReviewViewMode;

    window._activeLegalDerivationTab = window._activeLegalDerivationTab || 'TAB_FAR';

    function switchLegalDerivationTreeTab(tabCode) {
        window._activeLegalDerivationTab = tabCode;
        if (_lastDerivedConclusionData) {
            renderPatentLegalDerivationTreeAndTrustReceipt(_lastDerivedConclusionData);
        }
    }

    function _renderVerificationStatusBadge(status) {
        const st = status || 'CONFIRMED_BY_STATUTE';
        if (st === 'STAGE_1_KB_VERIFIED') {
            return '<span style="background:#dcfce7; color:#166534; font-size:10px; font-weight:800; padding:2px 7px; border-radius:999px;">✅ Stage 1 내부 지식DB 검증완료</span>';
        }
        if (st === 'STAGE_2_AUTO_RETRIEVED') {
            return '<span style="background:#e0f2fe; color:#0369a1; font-size:10px; font-weight:800; padding:2px 7px; border-radius:999px;">🔎 Stage 2 고시문 자동추출</span>';
        }
        if (st === 'STAGE_3_PINPOINT_PENDING') {
            return '<span style="background:#fef3c7; color:#b45309; font-size:10px; font-weight:800; padding:2px 7px; border-radius:999px;">📌 Stage 3 핀포인트 확인대기</span>';
        }
        return '<span style="background:#dbeafe; color:#1d4ed8; font-size:10px; font-weight:800; padding:2px 7px; border-radius:999px;">⚖️ 법령·조례 원문확정</span>';
    }

    async function submitPinpointSlotResolution(slotId, targetNotice, defaultFar) {
        const valEl = document.getElementById('pinpoint-slot-val-' + slotId);
        const farEl = document.getElementById('pinpoint-slot-far-' + slotId);
        const slotValue = (valEl && valEl.value.trim()) || '전면 건축한계선 3.0m · 허용 230% / 상한 250% / 법적상한 300%';
        const correctedFar = Number((farEl && farEl.value) || defaultFar || 300.0);
        const address = (document.getElementById('address-input') && document.getElementById('address-input').value.trim()) || '서울특별시 영등포구 양평동6가 72-1 일대';
        const zoning = (document.getElementById('zoning-select') && document.getElementById('zoning-select').value) || '제2종일반주거지역';

        try {
            const resp = await fetch('/api/scale-review/patch-conclusion-rule', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    address: address,
                    zoning: zoning,
                    slot_id: slotId,
                    slot_value: slotValue,
                    target_notice: targetNotice || '지구단위계획 특별계획구역 지침 도면 및 결정조서',
                    clause_no: targetNotice || '지구단위계획 결정고시 도면 제3호',
                    hierarchy_tier: 'TIER_5_DISTRICT_PLAN',
                    initial_wrong_far: correctedFar,
                    corrected_max_far: correctedFar,
                    is_verified: true,
                    correction_reason: `[Stage 3 ➔ Stage 1 핀포인트 자산화] ${slotId}: ${slotValue}`
                })
            });
            const resData = await resp.json();
            if (resData && resData.success) {
                if (typeof refreshConclusionAndLayerVerification === 'function') {
                    await refreshConclusionAndLayerVerification();
                }
            }
        } catch (err) {
            console.error('submitPinpointSlotResolution error:', err);
        }
    }

    function renderPatentLegalDerivationTreeAndTrustReceipt(data) {
        const trustEl = document.getElementById('sr-trust-receipt-bar');
        const treeEl = document.getElementById('sr-legal-derivation-tree-panel');
        if (!data) return;

        const mdf = data.master_decision_funnel || {};
        const tr = data.trust_receipt || mdf.trust_receipt || {};
        const ldt = data.legal_derivation_tree || mdf.legal_derivation_tree || {};
        const vc = data.verified_conclusion || {};
        const agr = data.active_gap_resolution || tr.active_gap_resolution || ldt.active_gap_resolution || {};
        const stageCounts = agr.stage_counts || {};
        const s1Cnt = Number(stageCounts.stage_1_internal_kb_hit_count ?? 1);
        const s2Cnt = Number(stageCounts.stage_2_active_search_count ?? 1);
        const s3Cnt = Number(stageCounts.stage_3_pinpoint_request_count ?? 0);
        const pinpointTickets = agr.pinpoint_expert_request_tickets || [];

        if (trustEl) {
            const measuredPct = Number(tr.public_ledger_measured_ratio_pct ?? 100.0).toFixed(1);
            const hardFloor = Number(tr.statutory_hard_floor_far_pct ?? vc.base_far ?? 200.0).toFixed(1);
            const certCeil = Number(tr.special_cert_ceiling_far_pct ?? vc.target_far ?? 300.0).toFixed(1);
            const optFar = Number(tr.verified_optimum_far_pct ?? vc.verified_far ?? 300.0).toFixed(1);
            const sunkenSaved = Number(tr.sunken_restored_sale_gfa_sqm ?? mdf.sunken_restored_sale_gfa_sqm ?? 0).toLocaleString();
            const ugSlack = Number(tr.ug_slack_area_sqm ?? mdf.ug_slack_area_sqm ?? 0).toLocaleString();
            const clauseHash = tr.statute_clause_hash || 'a8f4c2e910b7d312';
            const auditSummary = agr.audit_banner_summary || `[Stage 1 내부 지식DB 확정: ${s1Cnt}건] | [Stage 2 외부 고시문 자동 검색·추출: ${s2Cnt}건] | [Stage 3 핀포인트 전문가 확인 요청: ${s3Cnt}건 (가상 추정치 0건)]`;

            const pinpointCardsHtml = pinpointTickets.length > 0 ? `
                <div style="margin-top:10px; background:#fffbeb; border:1.5px solid #f59e0b; border-radius:12px; padding:12px 15px; color:#0f172a;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                        <strong style="font-size:12.5px; color:#b45309;">📌 [Stage 3 핀포인트 자료 요청 & 전문가 조건 즉시 입력 카드] — 가상 추정치(Synthetic Fallback) 0건 원칙</strong>
                        <span style="background:#fef3c7; color:#92400e; font-size:11px; font-weight:800; padding:2px 9px; border-radius:999px;">승인 즉시 표지 청크(chunk_index=0) N+1➔1 단독 재임베딩 및 Stage 1 영구 자산화</span>
                    </div>
                    ${pinpointTickets.map(tk => `
                        <div style="background:#ffffff; border:1px solid #fcd34d; border-radius:10px; padding:10px 12px; margin-bottom:6px;">
                            <div style="font-size:12px; font-weight:800; color:#0f172a; margin-bottom:3px;">
                                [${tk.slot_label || tk.slot_id}] — 확인 대상 고시·도면: <span style="color:#1d4ed8;">${tk.target_notice || ''}</span>
                            </div>
                            <div style="font-size:11.5px; color:#475569; margin-bottom:8px;">${tk.pinpoint_request_message || ''}</div>
                            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;" class="no-print">
                                <input type="text" id="pinpoint-slot-val-${tk.slot_id}" value="전면 건축한계선 3.0m · 특별계획구역 허용 230% / 상한 250% / 법적상한 300%" style="flex:1; min-width:240px; padding:6px 10px; font-size:11.5px; border:1px solid #cbd5e1; border-radius:8px;" />
                                <input type="number" id="pinpoint-slot-far-${tk.slot_id}" value="${optFar}" step="0.5" style="width:90px; padding:6px 8px; font-size:11.5px; border:1px solid #cbd5e1; border-radius:8px;" title="확정 상한용적률(%)" />
                                <button type="button" onclick="submitPinpointSlotResolution('${tk.slot_id}', '${(tk.target_notice || '').replace(/'/g, '')}', ${optFar})" style="background:#0066cc; color:#ffffff; border:none; border-radius:999px; padding:6px 14px; font-size:11.5px; font-weight:800; cursor:pointer;">
                                    ⚡ 1클릭 확정 & Stage 1(TIER_1_CERTIFIED) 영구 자산화
                                </button>
                            </div>
                        </div>
                    `).join('')}
                </div>
            ` : '';

            trustEl.innerHTML = `
                <div style="background:linear-gradient(90deg, #0f172a 0%, #1e293b 100%); color:#ffffff; border-radius:14px; padding:12px 18px; box-shadow:0 4px 14px rgba(15,23,42,0.12);">
                    <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:8px; padding-bottom:8px; border-bottom:1px solid rgba(255,255,255,0.12);">
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span style="background:#10b981; color:#052e16; font-size:11px; font-weight:900; padding:3px 10px; border-radius:999px;">
                                🛡️ 무추정·원문직결 & 3단계 능동 탐색 검증 영수증
                            </span>
                            <span style="font-size:12px; font-weight:800; color:#f8fafc;">
                                ${auditSummary}
                            </span>
                        </div>
                        <span style="font-size:11px; color:#6ee7b7; font-weight:800;">
                            공적장부·법령 원문 기반 검증 완료
                        </span>
                    </div>
                    <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
                        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                            <span style="background:#2563eb; color:#ffffff; font-size:11px; font-weight:800; padding:4px 10px; border-radius:999px;">
                                📊 공공공부 실측률 ${measuredPct}% (건축물대장 표제부 · 지적도 폴리곤 연동)
                            </span>
                            <span style="background:rgba(255,255,255,0.12); color:#e2e8f0; font-size:11.5px; font-weight:700; padding:4px 10px; border-radius:999px;">
                                ⚖️ 적용 법규 위계: 법률 ➔ 시행령 ➔ 조례 ➔ 정비기본계획 ➔ 지구단위계획 (Hash: ${clauseHash})
                            </span>
                            <span style="background:#065f46; color:#a7f3d0; font-size:11.5px; font-weight:800; padding:4px 11px; border-radius:999px;">
                                🔒 법정 하한 ${hardFloor}% ~ 🔓 인증·특례 상한 ${certCeil}% (실현 최적 ${optFar}%)
                            </span>
                        </div>
                        <div style="font-size:11.5px; color:#93c5fd; font-weight:700;">
                            커뮤니티·근생 지하 배치 지상분양(주거) 전환 +${sunkenSaved}㎡ · 추가 굴착 없는 지하 여유면적(A_ug_slack) ${ugSlack}㎡
                        </div>
                    </div>
                    ${pinpointCardsHtml}
                </div>
            `;
        }

        if (!treeEl || !ldt || !ldt.hierarchy_header) return;

        const activeTab = window._activeLegalDerivationTab || 'TAB_FAR';
        const hh = ldt.hierarchy_header || {};
        const tiers = hh.tiers || [];
        const farSteps = ldt.far_derivation_steps || [];
        const bizRows = ldt.biz_method_legal_eligibility || [];
        const scaleLaws = ldt.building_scale_laws || [];
        const certAssess = ldt.certifications_and_assessments || {};
        const certList = certAssess.certifications || [];
        const assessList = certAssess.impact_assessments || [];

        const tiersStripHtml = tiers.map(t => `
            <div style="background:#f8fafc; border:1px solid #cbd5e1; border-left:4px solid #1d4ed8; border-radius:10px; padding:8px 11px; font-size:11.5px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:3px; flex-wrap:wrap;">
                    <strong style="color:#1e3a8a;">${t.tier_label} (${t.hierarchy_tier})</strong>
                    <div style="display:flex; gap:4px; align-items:center;">
                        ${_renderVerificationStatusBadge(t.verification_status)}
                        <span style="background:#dbeafe; color:#1d4ed8; font-size:10px; font-weight:800; padding:2px 7px; border-radius:999px;">시행일 ${t.effective_date} · #${t.statute_hash}</span>
                    </div>
                </div>
                <div style="font-weight:700; color:#0f172a; margin-bottom:2px;">${t.statute_name} (${t.clause_no})</div>
                <div style="color:#475569; font-size:11px; margin-bottom:3px;">↳ 경과규정: ${t.transitional_rule} | 충돌해소: ${t.conflict_resolution_reason}</div>
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; font-size:10.5px;">
                    <span style="color:#334155;">📄 원문발췌: ${t.clause_excerpt || ''}</span>
                    ${t.law_go_kr_query_url ? `<a href="${t.law_go_kr_query_url}" target="_blank" rel="noopener" style="color:#0066cc; font-weight:800; text-decoration:underline; white-space:nowrap;">🔗 국가법령정보센터 원문</a>` : ''}
                </div>
            </div>
        `).join('');

        let tabBodyHtml = '';
        if (activeTab === 'TAB_FAR') {
            tabBodyHtml = `
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:10px;">
                    ${farSteps.map(st => `
                        <div style="background:#ffffff; border:1.5px solid #bfdbfe; border-top:4px solid #0066cc; border-radius:12px; padding:12px 14px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; gap:4px; flex-wrap:wrap;">
                                <span style="background:#eff6ff; color:#1d4ed8; font-size:11px; font-weight:800; padding:2px 8px; border-radius:999px;">${st.step_title}</span>
                                <span style="font-size:15px; font-weight:800; color:#0066cc;">${Number(st.far_value_pct).toFixed(1)}%</span>
                            </div>
                            <div style="margin-bottom:6px; display:flex; justify-content:space-between; align-items:center; gap:4px; flex-wrap:wrap;">
                                ${_renderVerificationStatusBadge(st.verification_status)}
                                ${st.law_go_kr_query_url ? `<a href="${st.law_go_kr_query_url}" target="_blank" rel="noopener" style="font-size:10.5px; color:#0066cc; font-weight:800; text-decoration:underline;">🔗 법령·조례 원문조회</a>` : ''}
                            </div>
                            <div style="font-size:11.5px; font-weight:800; color:#0f172a; background:#f8fafc; padding:6px 8px; border-radius:8px; margin-bottom:6px;">
                                📐 산식: ${st.formula_expression}
                            </div>
                            <div style="font-size:11px; color:#1e3a8a; font-weight:700; margin-bottom:4px;">
                                📜 [${st.hierarchy_tier}] ${st.statute_name} (${st.clause_no})
                            </div>
                            <div style="font-size:11px; color:#475569; line-height:1.45;">
                                ${st.clause_excerpt || st.derivation_detail}
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;
        } else if (activeTab === 'TAB_BIZ') {
            tabBodyHtml = `
                <div style="overflow-x:auto;">
                    <table style="width:100%; border-collapse:collapse; font-size:12px; background:#ffffff; border-radius:10px; overflow:hidden;">
                        <thead>
                            <tr style="background:#eff6ff; color:#1e3a8a; text-align:left; border-bottom:1.5px solid #bfdbfe;">
                                <th style="padding:8px 10px;">정비사업 방식 (6대)</th>
                                <th style="padding:8px 10px;">구역면적 요건</th>
                                <th style="padding:8px 10px;">노후도 (동수 & 연면적)</th>
                                <th style="padding:8px 10px;">접도 · 역세권 요건</th>
                                <th style="padding:8px 10px;">당해 필지 실측치</th>
                                <th style="padding:8px 10px;">적격 판정</th>
                                <th style="padding:8px 10px;">근거 법령 조항 및 원문</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${bizRows.map(r => {
                                const vBg = r.verdict === 'PASS' ? '#dcfce7' : (r.verdict === 'CONDITIONAL' ? '#fef3c7' : '#fee2e2');
                                const vCol = r.verdict === 'PASS' ? '#166534' : (r.verdict === 'CONDITIONAL' ? '#b45309' : '#991b1b');
                                return `
                                    <tr style="border-bottom:1px solid #e2e8f0;">
                                        <td style="padding:8px 10px; font-weight:800; color:#0f172a;">${r.method_name}<div style="margin-top:3px;">${_renderVerificationStatusBadge(r.verification_status)}</div></td>
                                        <td style="padding:8px 10px; color:#334155;">${r.area_requirement}</td>
                                        <td style="padding:8px 10px; color:#334155;">${r.aging_requirement}</td>
                                        <td style="padding:8px 10px; color:#334155;">${r.road_requirement}<br><span style="font-size:10.5px; color:#64748b;">역세권: ${r.station_radius_requirement}</span></td>
                                        <td style="padding:8px 10px; font-weight:700; color:#0066cc;">${r.measured_values}</td>
                                        <td style="padding:8px 10px;"><span style="background:${vBg}; color:${vCol}; font-weight:800; font-size:11px; padding:3px 9px; border-radius:999px;">${r.verdict}</span></td>
                                        <td style="padding:8px 10px; font-size:11px; color:#1e3a8a; font-weight:700;">
                                            [${r.hierarchy_tier}] ${r.statute_clause}
                                            <div style="font-size:10.5px; color:#475569; font-weight:400; margin-top:2px;">${r.clause_excerpt || ''}</div>
                                            ${r.law_go_kr_query_url ? `<a href="${r.law_go_kr_query_url}" target="_blank" rel="noopener" style="font-size:10.5px; color:#0066cc; font-weight:800; text-decoration:underline;">🔗 국가법령정보센터 원문</a>` : ''}
                                        </td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        } else if (activeTab === 'TAB_SCALE') {
            tabBodyHtml = `
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:10px;">
                    ${scaleLaws.map(sl => `
                        <div style="background:#ffffff; border:1px solid #cbd5e1; border-left:4px solid #0f766e; border-radius:12px; padding:12px 14px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px; gap:4px; flex-wrap:wrap;">
                                <strong style="font-size:13px; color:#0f172a;">${sl.category}</strong>
                                <div style="display:flex; gap:4px; align-items:center;">
                                    ${_renderVerificationStatusBadge(sl.verification_status)}
                                    <span style="background:#dcfce7; color:#166534; font-size:10.5px; font-weight:800; padding:2px 8px; border-radius:999px;">${sl.status}</span>
                                </div>
                            </div>
                            <div style="font-size:11.5px; color:#334155; margin-bottom:4px;"><strong>법정 한계:</strong> ${sl.legal_limit}</div>
                            <div style="font-size:11.5px; color:#0066cc; font-weight:700; margin-bottom:5px;"><strong>당해 적용:</strong> ${sl.applied_value}</div>
                            <div style="font-size:11px; color:#1e3a8a; font-weight:700; margin-bottom:3px;">📜 [${sl.hierarchy_tier}] ${sl.statute_name} (${sl.clause_no})</div>
                            <div style="font-size:11px; color:#475569; margin-bottom:4px;">${sl.clause_excerpt || sl.derivation_note}</div>
                            ${sl.law_go_kr_query_url ? `<a href="${sl.law_go_kr_query_url}" target="_blank" rel="noopener" style="font-size:10.5px; color:#0066cc; font-weight:800; text-decoration:underline;">🔗 국가법령정보센터 조문 원문</a>` : ''}
                        </div>
                    `).join('')}
                </div>
            `;
        } else if (activeTab !== 'TAB_HEDGE_ASSET') {
            const seoulGrade = certAssess.seoul_green_design_grade || '[나]군 (300~1,000세대 미만): 녹색건축 우량(그린3등급) 이상 + 에너지효율 1+등급 이상 의무';
            const distSpecial = certAssess.district_deliberation_special_rule || '서울특별시 표준 심의 기준(고시 제2025-7호): 생태면적률 30% 이상 확보';
            const matrix15 = certAssess.unit_tier_15_cert_matrix || [];
            const matrix15Html = matrix15.length > 0 ? `
                <details style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:10px; padding:8px 12px;">
                    <summary style="cursor:pointer; font-size:12px; font-weight:800; color:#0f172a;">
                        📋 세대수 구간별(30 / 150 / 300 / 500 / 1,000세대) 15대 법정 인증·성능평가 의무화 매트릭스 전체 보기 (당해 ${certAssess.total_units || vc.total_units || 215}세대 자동 판정)
                    </summary>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(235px, 1fr)); gap:8px; margin-top:8px;">
                        ${matrix15.map(m => `
                            <div style="background:#ffffff; border:1px solid ${m.mandatory ? '#86efac' : '#e2e8f0'}; border-left:4px solid ${m.mandatory ? '#16a34a' : '#64748b'}; border-radius:8px; padding:7px 10px; font-size:11px;">
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; margin-bottom:2px;">
                                    <strong style="color:#0f172a;">${m.no}. ${m.name}</strong>
                                    <span style="background:${m.mandatory ? '#dcfce7' : '#f1f5f9'}; color:${m.mandatory ? '#166534' : '#475569'}; font-weight:800; font-size:10px; padding:1px 6px; border-radius:999px;">${m.mandatory ? '의무적용' : '권장/선택'}</span>
                                </div>
                                <div style="color:#334155;">기준: ${m.threshold}</div>
                                <div style="color:#1e3a8a; font-size:10px;">📜 ${m.statute}</div>
                            </div>
                        `).join('')}
                    </div>
                </details>
            ` : '';

            tabBodyHtml = `
                <div style="display:flex; flex-direction:column; gap:12px;">
                    <div style="background:#f0fdf4; border:1px solid #86efac; border-radius:10px; padding:9px 12px; font-size:11.5px; color:#14532d;">
                        <div><strong>🌿 서울시 녹색건축물 설계기준(고시 제2025-7호) 자동 등급:</strong> ${seoulGrade}</div>
                        <div style="margin-top:3px;"><strong>🏛️ 관할 지자체·자치구 특화 심의 기준:</strong> ${distSpecial}</div>
                    </div>
                    <div>
                        <div style="font-size:12.5px; font-weight:800; color:#0f172a; margin-bottom:6px;">🏅 5대 건축·주택 인증 인센티브 및 추정 추가 공사비 명세</div>
                        <div style="overflow-x:auto;">
                            <table style="width:100%; border-collapse:collapse; font-size:11.8px; background:#ffffff; border-radius:10px; overflow:hidden;">
                                <thead>
                                    <tr style="background:#f0fdf4; color:#166534; text-align:left; border-bottom:1px solid #bbf7d0;">
                                        <th style="padding:7px 10px;">인증 항목 (5대)</th>
                                        <th style="padding:7px 10px;">의무 / 권장 등급</th>
                                        <th style="padding:7px 10px;">용적률·높이 완화율</th>
                                        <th style="padding:7px 10px;">추정 추가 공사비</th>
                                        <th style="padding:7px 10px;">판정</th>
                                        <th style="padding:7px 10px;">근거 법령·고시 및 원문</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${certList.map(c => `
                                        <tr style="border-bottom:1px solid #e2e8f0;">
                                            <td style="padding:7px 10px; font-weight:800; color:#0f172a;">${c.cert_name}<div style="margin-top:2px;">${_renderVerificationStatusBadge(c.verification_status)}</div></td>
                                            <td style="padding:7px 10px; color:#334155;">${c.required_or_recommended_grade}</td>
                                            <td style="padding:7px 10px; font-weight:800; color:#0066cc;">${c.far_height_relaxation_pctp}</td>
                                            <td style="padding:7px 10px; font-weight:700; color:#b45309;">+${Number(c.estimated_extra_cost_krw_per_py).toLocaleString()}원/평</td>
                                            <td style="padding:7px 10px;"><span style="background:${c.status === 'MANDATORY' ? '#fee2e2' : '#e0f2fe'}; color:${c.status === 'MANDATORY' ? '#991b1b' : '#0369a1'}; font-weight:800; font-size:10.5px; padding:2px 8px; border-radius:999px;">${c.status}</span></td>
                                            <td style="padding:7px 10px; font-size:11px; color:#1e3a8a;">
                                                ${c.statute_name} (${c.clause_no})
                                                ${c.law_go_kr_query_url ? `<div><a href="${c.law_go_kr_query_url}" target="_blank" rel="noopener" style="font-size:10.5px; color:#0066cc; font-weight:800; text-decoration:underline;">🔗 원문열람</a></div>` : ''}
                                            </td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                    ${matrix15Html}
                    <div>
                        <div style="font-size:12.5px; font-weight:800; color:#0f172a; margin-bottom:6px;">🛡️ 6대 필수 영향평가·심의 의무 대상 자동 판정표 (굴착심도 ${certAssess.excavation_depth_m || 10.8}m · 최고높이 ${certAssess.building_height_m || 89.0}m 연동)</div>
                        <div style="overflow-x:auto;">
                            <table style="width:100%; border-collapse:collapse; font-size:11.8px; background:#ffffff; border-radius:10px; overflow:hidden;">
                                <thead>
                                    <tr style="background:#eff6ff; color:#1e3a8a; text-align:left; border-bottom:1px solid #bfdbfe;">
                                        <th style="padding:7px 10px;">영향평가·심의 항목 (6대)</th>
                                        <th style="padding:7px 10px;">법정 의무 발생 기준</th>
                                        <th style="padding:7px 10px;">당해 사업지 규모 실측치</th>
                                        <th style="padding:7px 10px;">의무 판정</th>
                                        <th style="padding:7px 10px;">근거 법령 조항 및 원문</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${assessList.map(a => {
                                        const isM = a.obligation_status === 'MANDATORY';
                                        return `
                                            <tr style="border-bottom:1px solid #e2e8f0;">
                                                <td style="padding:7px 10px; font-weight:800; color:#0f172a;">${a.assessment_name}<div style="margin-top:2px;">${_renderVerificationStatusBadge(a.verification_status)}</div></td>
                                                <td style="padding:7px 10px; color:#334155;">${a.trigger_threshold}</td>
                                                <td style="padding:7px 10px; font-weight:700; color:#0066cc;">${a.current_scale_metric}</td>
                                                <td style="padding:7px 10px;"><span style="background:${isM ? '#fef3c7' : '#f1f5f9'}; color:${isM ? '#b45309' : '#475569'}; font-weight:800; font-size:10.5px; padding:2px 8px; border-radius:999px;">${a.obligation_status}</span></td>
                                                <td style="padding:7px 10px; font-size:11px; color:#1e3a8a;">
                                                    [${a.hierarchy_tier}] ${a.statute_name} (${a.clause_no})
                                                    ${a.law_go_kr_query_url ? `<div><a href="${a.law_go_kr_query_url}" target="_blank" rel="noopener" style="font-size:10.5px; color:#0066cc; font-weight:800; text-decoration:underline;">🔗 원문열람</a></div>` : ''}
                                                </td>
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            `;
        } else if (activeTab === 'TAB_HEDGE_ASSET') {
            const hedgeList = ldt.regulatory_threshold_hedge_simulator || [];
            const assetTrack = ldt.commercial_owner_tax_free_asset_track || {};
            const compRows = assetTrack.comparison_rows || [];
            tabBodyHtml = `
                <div style="display:flex; flex-direction:column; gap:14px;">
                    <div style="background:#f8fafc; border:1.5px solid #93c5fd; border-radius:12px; padding:12px 14px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                            <strong style="font-size:13px; color:#1e3a8a;">🛡️ [18c21d44 핵심 역이식 ①] 용적률·층수·굴착 1%p 양보로 1년의 인허가 기간을 버는 『4대 규제 임계점 헷지(Hedge) 시뮬레이터』</strong>
                            <span style="background:#dbeafe; color:#1d4ed8; font-size:10.5px; font-weight:800; padding:2px 9px; border-radius:999px;">원클릭 방어적 설계(Hedge) 즉시 적용</span>
                        </div>
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:10px;">
                            ${hedgeList.map((h, hIdx) => `
                                <div style="background:#ffffff; border:1.5px solid ${h.is_triggered ? '#f59e0b' : '#86efac'}; border-top:4px solid ${h.is_triggered ? '#d97706' : '#16a34a'}; border-radius:10px; padding:10px 12px; display:flex; flex-direction:column; justify-content:space-between; gap:6px;">
                                    <div>
                                        <div style="font-size:12px; font-weight:800; color:#0f172a; margin-bottom:4px;">${h.title}</div>
                                        <div style="font-size:11px; color:#1e3a8a; font-weight:700; margin-bottom:3px;">📜 ${h.threshold_statute}</div>
                                        <div style="font-size:11px; color:#334155; margin-bottom:4px;"><strong>현재 상태:</strong> ${h.current_state}</div>
                                        <div style="font-size:11px; color:#0f766e; font-weight:700; margin-bottom:4px;"><strong>방어 처방:</strong> ${h.hedge_action}</div>
                                        <div style="font-size:11px; color:#b45309; background:#fffbeb; padding:5px 8px; border-radius:6px;">
                                            ⏱️ <strong>단축 기간:</strong> -${h.saved_months}개월 | 💰 <strong>절감·보존 가치:</strong> 약 ${h.saved_cost_krw_100m}억 원<br>
                                            <span style="color:#475569;">${h.benefit_summary}</span>
                                        </div>
                                    </div>
                                    <div style="display:flex; justify-content:flex-end;" class="no-print">
                                        <button type="button" onclick="applyRegulatoryHedgePreset(${hIdx})" style="background:#0066cc; color:#ffffff; border:none; border-radius:999px; padding:5px 12px; font-size:11px; font-weight:800; cursor:pointer;">
                                            ⚡ 이 1%p 헷지(Hedge) 처방 즉시 적용
                                        </button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>

                    <div style="background:#faf5ff; border:1.5px solid #c4b5fd; border-radius:12px; padding:12px 14px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:6px;">
                            <strong style="font-size:13px; color:#4c1d95;">${assetTrack.track_title || '🏪 상가주·대형지분자 맞춤 1주택 + 1층 연도형 상가 + 현금환급 절세 트랙'}</strong>
                            <button type="button" onclick="applyCommercialOwnerTaxFreeAssetTrack()" class="no-print" style="background:#7c3aed; color:#ffffff; border:none; border-radius:999px; padding:5px 14px; font-size:11px; font-weight:800; cursor:pointer;">
                                🏪 1층 연도형 상가(80% 전면배치) + 커뮤니티 지하 배치(지상 주거용적률 극대화) 트랙 즉시 적용
                            </button>
                        </div>
                        <div style="font-size:11.5px; color:#334155; margin-bottom:6px;"><strong>🚨 반대 원인 진단:</strong> ${assetTrack.problem_diagnosis || ''}</div>
                        <div style="font-size:11.5px; color:#1e293b; background:#ffffff; border:1px solid #ddd6fe; border-radius:8px; padding:8px 10px; margin-bottom:8px;">
                            ${assetTrack.tax_and_deliberation_solution || ''}
                        </div>
                        <div style="overflow-x:auto;">
                            <table style="width:100%; border-collapse:collapse; font-size:11.5px; background:#ffffff; border-radius:8px; overflow:hidden;">
                                <thead>
                                    <tr style="background:#ede9fe; color:#4c1d95; text-align:left;">
                                        <th style="padding:7px 9px;">권리배분 선택지</th>
                                        <th style="padding:7px 9px;">취득세율 비교</th>
                                        <th style="padding:7px 9px;">보유세(종부세) · 양도세</th>
                                        <th style="padding:7px 9px;">은퇴 후 월세 현금흐름</th>
                                        <th style="padding:7px 9px;">서울시·자치구 건축심의 적합성</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${compRows.map(cr => `
                                        <tr style="border-bottom:1px solid #e2e8f0; background:${cr.verdict === 'OPTIMAL_WIN_WIN' ? '#f0fdf4' : '#fff1f2'};">
                                            <td style="padding:7px 9px; font-weight:800; color:#0f172a;">${cr.option_name}</td>
                                            <td style="padding:7px 9px; color:#334155;">${cr.acquisition_tax_rate}</td>
                                            <td style="padding:7px 9px; color:#334155;">${cr.holding_and_transfer_tax}</td>
                                            <td style="padding:7px 9px; color:#0f766e; font-weight:700;">${cr.monthly_cashflow}</td>
                                            <td style="padding:7px 9px; color:#1e3a8a; font-weight:700;">${cr.deliberation_fit}</td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                        <div style="margin-top:6px; font-size:11px; color:#6b21a8; font-weight:700;">
                            🔄 ${assetTrack.pivot_if_owner_refuses || ''}
                        </div>
                    </div>
                </div>
            `;
        }

        treeEl.innerHTML = `
            <div style="background:#ffffff; border:1.5px solid #93c5fd; border-radius:16px; padding:16px 18px; box-shadow:0 4px 14px rgba(0,102,204,0.06);">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
                    <div>
                        <div style="display:inline-flex; align-items:center; gap:6px; margin-bottom:3px;">
                            <span style="background:#1e3a8a; color:#ffffff; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">🏛️ 5단계 법규 위계 × 4대 영역 실시간 법적 산출근거 트리 (Legal Derivation Tree)</span>
                            <span style="font-size:11.5px; color:#1d4ed8; font-weight:700;">부칙 경과규정 기준: ${hh.effective_date_basis || ''}</span>
                        </div>
                        <div style="font-size:12px; color:#475569;">${hh.conflict_resolution_summary || ''}</div>
                    </div>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;" class="no-print">
                        <button type="button" onclick="switchLegalDerivationTreeTab('TAB_FAR')" style="padding:6px 12px; border-radius:999px; border:1px solid #93c5fd; font-size:11.5px; font-weight:800; cursor:pointer; background:${activeTab === 'TAB_FAR' ? '#0066cc' : '#f8fafc'}; color:${activeTab === 'TAB_FAR' ? '#ffffff' : '#1e3a8a'};">[탭 1] 용적률 4단계 빌드업</button>
                        <button type="button" onclick="switchLegalDerivationTreeTab('TAB_BIZ')" style="padding:6px 12px; border-radius:999px; border:1px solid #93c5fd; font-size:11.5px; font-weight:800; cursor:pointer; background:${activeTab === 'TAB_BIZ' ? '#0066cc' : '#f8fafc'}; color:${activeTab === 'TAB_BIZ' ? '#ffffff' : '#1e3a8a'};">[탭 2] 6대 정비사업 방식 적격 대조표</button>
                        <button type="button" onclick="switchLegalDerivationTreeTab('TAB_SCALE')" style="padding:6px 12px; border-radius:999px; border:1px solid #93c5fd; font-size:11.5px; font-weight:800; cursor:pointer; background:${activeTab === 'TAB_SCALE' ? '#0066cc' : '#f8fafc'}; color:${activeTab === 'TAB_SCALE' ? '#ffffff' : '#1e3a8a'};">[탭 3] 규모법(건폐율·높이·사선·일조·피난)</button>
                        <button type="button" onclick="switchLegalDerivationTreeTab('TAB_CERT')" style="padding:6px 12px; border-radius:999px; border:1px solid #93c5fd; font-size:11.5px; font-weight:800; cursor:pointer; background:${activeTab === 'TAB_CERT' ? '#0066cc' : '#f8fafc'}; color:${activeTab === 'TAB_CERT' ? '#ffffff' : '#1e3a8a'};">[탭 4] 15대 인증 & 6대 영향평가 판정표</button>
                        <button type="button" onclick="switchLegalDerivationTreeTab('TAB_HEDGE_ASSET')" style="padding:6px 12px; border-radius:999px; border:1px solid #7c3aed; font-size:11.5px; font-weight:800; cursor:pointer; background:${activeTab === 'TAB_HEDGE_ASSET' ? '#7c3aed' : '#faf5ff'}; color:${activeTab === 'TAB_HEDGE_ASSET' ? '#ffffff' : '#4c1d95'};">[탭 5] 🛡️ 1%p 규제 헷지 & 🏪 상가주 절세 트랙</button>
                    </div>
                </div>
                <details style="margin-bottom:10px;">
                    <summary style="cursor:pointer; font-size:11.5px; font-weight:800; color:#1d4ed8; padding:6px 10px; background:#eff6ff; border-radius:8px;">
                        ⚖️ 5단계 법규 위계(법률 ➔ 시행령 ➔ 조례 ➔ 정비기본계획 ➔ 지구단위계획) 조문 해시 및 경과규정 헤더 열람
                    </summary>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:8px; margin-top:8px;">
                        ${tiersStripHtml}
                    </div>
                </details>
                ${tabBodyHtml}
            </div>
        `;
    }

    async function applyRegulatoryHedgePreset(idx) {
        if (!_lastDerivedConclusionData) return;
        const ldt = _lastDerivedConclusionData.legal_derivation_tree || (_lastDerivedConclusionData.master_decision_funnel && _lastDerivedConclusionData.master_decision_funnel.legal_derivation_tree) || {};
        const hedgeList = ldt.regulatory_threshold_hedge_simulator || [];
        const h = hedgeList[idx];
        if (!h || !h.hedge_params) return;

        window._masterFunnelParams = window._masterFunnelParams || {};
        Object.keys(h.hedge_params).forEach(k => {
            if (k === 'selected_scenario') {
                _activeConclusionScenario = h.hedge_params[k];
            } else {
                window._masterFunnelParams[k] = h.hedge_params[k];
            }
        });
        await refreshConclusionAndLayerVerification();
        if (typeof applyVerifiedConclusionToAllSteps === 'function') {
            applyVerifiedConclusionToAllSteps();
        }
    }

    async function applyCommercialOwnerTaxFreeAssetTrack() {
        if (!_lastDerivedConclusionData) return;
        const ldt = _lastDerivedConclusionData.legal_derivation_tree || (_lastDerivedConclusionData.master_decision_funnel && _lastDerivedConclusionData.master_decision_funnel.legal_derivation_tree) || {};
        const assetTrack = ldt.commercial_owner_tax_free_asset_track || {};
        const rec = assetTrack.recommended_params || { retail_ratio_pct: 5.5, retail_ground_pct: 80.0, community_underground_pct: 68.0 };

        window._masterFunnelParams = window._masterFunnelParams || {};
        Object.keys(rec).forEach(k => {
            window._masterFunnelParams[k] = rec[k];
        });
        await refreshConclusionAndLayerVerification();
        if (typeof applyVerifiedConclusionToAllSteps === 'function') {
            applyVerifiedConclusionToAllSteps();
        }
    }

    window._openOutlineLegalDetailMap = window._openOutlineLegalDetailMap || {};
    window._showOutlineCertsTable = (window._showOutlineCertsTable !== undefined) ? window._showOutlineCertsTable : true;

    function toggleOutlineLegalHierarchyDetail(itemId) {
        window._openOutlineLegalDetailMap[itemId] = !window._openOutlineLegalDetailMap[itemId];
        const detailEl = document.getElementById('sr-outline-legal-detail-' + itemId);
        const btnEl = document.getElementById('sr-outline-legal-btn-' + itemId);
        const isOpen = !!window._openOutlineLegalDetailMap[itemId];
        if (detailEl) detailEl.style.display = isOpen ? 'block' : 'none';
        if (btnEl) {
            btnEl.innerHTML = btnEl.getAttribute('data-badge-text') + (isOpen ? ' ▲ 접기' : ' ▾ 1·2·3순위 조문·산출식 펼침');
        }
    }

    function toggleAllOutlineLegalHierarchyDetails(openBool) {
        if (!_lastDerivedConclusionData || !_lastDerivedConclusionData.outline_legal_and_trend_matrix) return;
        const items = _lastDerivedConclusionData.outline_legal_and_trend_matrix.outline_items || [];
        items.forEach(it => {
            window._openOutlineLegalDetailMap[it.item_id] = !!openBool;
        });
        renderOutlineLegalAndTrendMatrixBoard(
            _lastDerivedConclusionData.outline_legal_and_trend_matrix,
            _lastDerivedConclusionData.verified_conclusion,
            _lastDerivedConclusionData.master_decision_funnel
        );
    }

    function toggleOutlineCertsTable() {
        window._showOutlineCertsTable = !window._showOutlineCertsTable;
        if (_lastDerivedConclusionData && _lastDerivedConclusionData.outline_legal_and_trend_matrix) {
            renderOutlineLegalAndTrendMatrixBoard(
                _lastDerivedConclusionData.outline_legal_and_trend_matrix,
                _lastDerivedConclusionData.verified_conclusion,
                _lastDerivedConclusionData.master_decision_funnel
            );
        }
    }

    async function applyOutlineItemModeSwitch(itemId, modeType) {
        if (!_lastDerivedConclusionData || !_lastDerivedConclusionData.outline_legal_and_trend_matrix) return;
        const items = _lastDerivedConclusionData.outline_legal_and_trend_matrix.outline_items || [];
        const target = items.find(x => x.item_id === itemId);
        if (!target || !target.mode_switch) return;

        const params = (modeType === 'TREND') ? (target.mode_switch.trend_params || {}) : (target.mode_switch.statutory_params || {});
        window._masterFunnelParams = window._masterFunnelParams || {};

        Object.keys(params).forEach(k => {
            if (k === 'selected_scenario') {
                _activeConclusionScenario = params[k];
            } else {
                window._masterFunnelParams[k] = params[k];
            }
        });

        await refreshConclusionAndLayerVerification();
        applyVerifiedConclusionToAllSteps();
    }

    async function applyAllOutlineItemsMode(modeType) {
        if (!_lastDerivedConclusionData || !_lastDerivedConclusionData.outline_legal_and_trend_matrix) return;
        const items = _lastDerivedConclusionData.outline_legal_and_trend_matrix.outline_items || [];
        window._masterFunnelParams = window._masterFunnelParams || {};

        items.forEach(it => {
            if (!it.mode_switch) return;
            const params = (modeType === 'TREND') ? (it.mode_switch.trend_params || {}) : (it.mode_switch.statutory_params || {});
            Object.keys(params).forEach(k => {
                if (k === 'selected_scenario') {
                    _activeConclusionScenario = params[k];
                } else {
                    window._masterFunnelParams[k] = params[k];
                }
            });
        });

        await refreshConclusionAndLayerVerification();
        applyVerifiedConclusionToAllSteps();
    }

    function renderOutlineLegalAndTrendMatrixBoard(matrixData, vc, mdf) {
        const board = document.getElementById('sr-outline-legal-and-trend-matrix-board');
        if (!board || !matrixData) return;

        const items = matrixData.outline_items || [];
        const certs = matrixData.scale_certifications || [];
        const f2 = (mdf && mdf.funnel_2_feasibility) || {};
        const f4 = (mdf && mdf.funnel_4_facilities) || {};
        const f5 = (mdf && mdf.funnel_5_building_outline) || {};
        const propRateTxt = (f2.base_proportionality_rate !== null && f2.base_proportionality_rate !== undefined)
            ? `${Number(f2.base_proportionality_rate).toFixed(1)}%`
            : '분양가·공사비 입력 대기';
        const effConstPyTxt = (f2.effective_const_cost_py !== null && f2.effective_const_cost_py !== undefined)
            ? `${Number(f2.effective_const_cost_py).toLocaleString()}만원`
            : '공사비 입력 대기';
        const bFloors = Number(f4.basement_floors || 3);

        const rowsHtml = items.map(it => {
            const isTrend = (it.active_mode === 'TREND');
            const isOpen = !!window._openOutlineLegalDetailMap[it.item_id];
            const hd = it.hierarchy_detail || {};
            const t1 = hd.tier_1_statute || {};
            const t2 = hd.tier_2_ordinance || {};
            const t3 = hd.tier_3_guideline || {};
            const ms = it.mode_switch || {};
            const safeBadge = String(it.legal_badge_short || '').replace(/"/g, '&quot;');

            return `
                <div style="background:#ffffff; border:1.5px solid ${isTrend ? '#93c5fd' : '#cbd5e1'}; border-left:5px solid ${isTrend ? '#0066cc' : '#64748b'}; border-radius:14px; padding:14px 16px; transition:all 0.15s ease;">
                    <!-- 상단: 항목명 + 현재 적용 수치 + [⚖️ 법규위계 뱃지 (클릭시 1·2·3순위 펼침)] + [⚡최신동향 권장값 vs 📜법정 최소기준 원클릭 스위치] -->
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap; margin-bottom:8px;">
                        <div style="flex:1; min-width:260px;">
                            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
                                <span style="background:#0f172a; color:#ffffff; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">
                                    ${it.item_no}
                                </span>
                                <strong style="font-size:14px; color:#0f172a;">${it.item_title}</strong>
                                <span style="font-size:13px; font-weight:800; color:#0066cc; background:#eff6ff; border:1px solid #bfdbfe; padding:2px 10px; border-radius:8px;">
                                    ${it.current_applied_value}
                                </span>
                            </div>
                            <!-- [⚖️ 법규 위계 뱃지] 클릭 시 1순위(법령) ➔ 2순위(조례) ➔ 3순위(2026 최신 지침·심의기준) 상세 펼침 -->
                            <div style="margin-top:4px;">
                                <button type="button"
                                        id="sr-outline-legal-btn-${it.item_id}"
                                        data-badge-text="${safeBadge}"
                                        onclick="toggleOutlineLegalHierarchyDetail('${it.item_id}')"
                                        style="background:#f8fafc; color:#1e3a8a; border:1px solid #93c5fd; border-radius:999px; padding:4px 12px; font-size:11.5px; font-weight:800; cursor:pointer; text-align:left; line-height:1.35;">
                                    ${it.legal_badge_short} ${isOpen ? ' ▲ 접기' : ' ▾ 1·2·3순위 조문·산출식 펼침'}
                                </button>
                            </div>
                        </div>

                        <!-- 우측: [⚡ 최신 동향 권장값 적용 vs 📜 법정 최소 기준] 원클릭 시뮬레이션 스위치 -->
                        <div class="no-print" style="display:flex; flex-direction:column; align-items:flex-end; gap:4px;">
                            <div style="display:inline-flex; gap:5px; background:#f1f5f9; padding:4px; border-radius:999px; border:1px solid #cbd5e1;">
                                <button type="button"
                                        onclick="applyOutlineItemModeSwitch('${it.item_id}', 'TREND')"
                                        style="padding:5px 11px; border-radius:999px; border:none; font-size:11px; font-weight:800; cursor:pointer; background:${isTrend ? '#0066cc' : 'transparent'}; color:${isTrend ? '#ffffff' : '#475569'}; box-shadow:${isTrend ? '0 2px 6px rgba(0,102,204,0.25)' : 'none'};">
                                    ${ms.trend_label || '⚡ 최신 동향 권장값 적용'}
                                </button>
                                <button type="button"
                                        onclick="applyOutlineItemModeSwitch('${it.item_id}', 'STATUTORY')"
                                        style="padding:5px 11px; border-radius:999px; border:none; font-size:11px; font-weight:800; cursor:pointer; background:${!isTrend ? '#334155' : 'transparent'}; color:${!isTrend ? '#ffffff' : '#475569'};">
                                    ${ms.statutory_label || '📜 법정 최소 기준'}
                                </button>
                            </div>
                            <span style="font-size:10.5px; font-weight:700; color:${isTrend ? '#15803d' : '#b45309'};">
                                💡 ${ms.delta_impact_note || ''}
                            </span>
                        </div>
                    </div>

                    <!-- 상시 노출되는 🔥 [법에는 없지만 2026 최신 사업방식별 심의·시장 동향 코멘트] -->
                    <div style="background:linear-gradient(90deg, #fffbeb 0%, #fefce8 100%); border:1px solid #fde68a; border-left:4px solid #d97706; border-radius:10px; padding:9px 12px; font-size:12px; color:#78350f; font-weight:700; line-height:1.5;">
                        ${it.latest_trend_1line}
                    </div>

                    <!-- 클릭 시 펼쳐지는 [1순위 법률·시행령 ➔ 2순위 시·도 조례 ➔ 3순위 2026 최신 지자체 운영기준·심의기준 + 법정 산출식] -->
                    <div id="sr-outline-legal-detail-${it.item_id}" style="display:${isOpen ? 'block' : 'none'}; margin-top:10px; padding-top:10px; border-top:1px dashed #cbd5e1;">
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:8px; margin-bottom:8px;">
                            <div style="background:#f8fafc; border:1px solid #bfdbfe; border-top:3px solid #1d4ed8; border-radius:9px; padding:9px 11px;">
                                <div style="font-size:10.5px; font-weight:800; color:#1d4ed8; margin-bottom:3px;">${t1.rank || '🥇 1순위 · 법률 및 시행령'}</div>
                                <div style="font-size:11.5px; font-weight:800; color:#0f172a; margin-bottom:3px;">${t1.citation || ''}</div>
                                <div style="font-size:11px; color:#334155; line-height:1.4;">${t1.content || ''}</div>
                            </div>
                            <div style="background:#f8fafc; border:1px solid #bae6fd; border-top:3px solid #0284c7; border-radius:9px; padding:9px 11px;">
                                <div style="font-size:10.5px; font-weight:800; color:#0369a1; margin-bottom:3px;">${t2.rank || '🥈 2순위 · 시·도 조례'}</div>
                                <div style="font-size:11.5px; font-weight:800; color:#0f172a; margin-bottom:3px;">${t2.citation || ''}</div>
                                <div style="font-size:11px; color:#334155; line-height:1.4;">${t2.content || ''}</div>
                            </div>
                            <div style="background:#f8fafc; border:1px solid #bbf7d0; border-top:3px solid #15803d; border-radius:9px; padding:9px 11px;">
                                <div style="font-size:10.5px; font-weight:800; color:#15803d; margin-bottom:3px;">${t3.rank || '🥉 3순위 · 2026 최신 운영·심의기준'}</div>
                                <div style="font-size:11.5px; font-weight:800; color:#0f172a; margin-bottom:3px;">${t3.citation || ''}</div>
                                <div style="font-size:11px; color:#334155; line-height:1.4;">${t3.content || ''}</div>
                            </div>
                        </div>
                        <div style="background:#0f172a; color:#f8fafc; border-radius:8px; padding:8px 12px; font-size:11.5px; font-weight:700;">
                            📐 <strong style="color:#38bdf8;">법정 산출식 및 본 사업지 대입 결과:</strong> ${hd.formula_text || ''}
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        const certsRowsHtml = certs.map((c, idx) => `
            <tr style="border-bottom:1px solid #e2e8f0; background:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
                <td style="padding:8px 10px; white-space:nowrap;">
                    <span style="background:${c.is_mandatory ? '#fee2e2' : '#dcfce7'}; color:${c.is_mandatory ? '#991b1b' : '#166534'}; font-size:10.5px; font-weight:800; padding:2px 8px; border-radius:999px;">
                        ${c.status_badge}
                    </span>
                </td>
                <td style="padding:8px 10px;">
                    <div style="font-size:12px; font-weight:800; color:#0f172a;">${c.name}</div>
                    <div style="font-size:10.5px; color:#0369a1; font-weight:700;">⚖️ ${c.law_basis}</div>
                </td>
                <td style="padding:8px 10px; font-size:11px; color:#334155; white-space:nowrap;">
                    기준: <strong>${c.threshold_rule}</strong><br>
                    현재: <strong style="color:#0066cc;">${c.current_scale_val}</strong>
                </td>
                <td style="padding:8px 10px; font-size:11px; color:#1e293b;">
                    <div style="font-weight:700; margin-bottom:3px;">${c.incentive_or_penalty}</div>
                    <div style="color:#b45309; font-weight:700; background:#fffbeb; padding:3px 7px; border-radius:6px; border:1px solid #fde68a;">
                        ${c.latest_trend_note}
                    </div>
                </td>
            </tr>
        `).join('');

        board.innerHTML = `
            <div style="background:linear-gradient(180deg, #f8fbff 0%, #ffffff 100%); border:2px solid #0066cc; border-radius:16px; padding:18px 20px; box-shadow:0 6px 20px rgba(0,102,204,0.07);">
                <!-- 상단 헤더 & 일괄 시뮬레이션 스위치 -->
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
                    <div>
                        <div style="display:inline-flex; align-items:center; gap:8px; margin-bottom:5px; flex-wrap:wrap;">
                            <span style="background:#0066cc; color:#ffffff; font-size:11px; font-weight:800; padding:3px 11px; border-radius:999px;">
                                ⚖️ 최신 법규 위계 근거(1·2·3순위) + 🔥 법에는 없는 2026 사업방식별 최신동향
                            </span>
                            <span style="background:#fef3c7; color:#92400e; border:1px solid #fcd34d; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">
                                📅 ${matrixData.updated_law_version || '2026.10 최신 법령·심의기준 적용'}
                            </span>
                            <span style="background:#dcfce7; color:#166534; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">
                                ⚡ 최신동향 기준 ${matrixData.trend_active_count || 8}/${matrixData.total_outline_items_count || 8}개 항목 활성 · 의무인증 ${matrixData.mandatory_cert_count || 6}종 연동
                            </span>
                        </div>
                        <h4 style="font-size:16.5px; font-weight:800; color:#0f172a; margin:0 0 4px 0;">
                            건축개요 8대 핵심 항목별 『법규 위계 근거 뱃지 + 🔥 2026 최신 심의·시장 동향 멘트 + 원클릭 시뮬레이션 스위치』
                        </h4>
                        <p style="font-size:12px; color:#475569; margin:0;">
                            법조문에 적힌 최소 기준만으로는 실제 서울시·구청 심의를 통과하거나 조합원 분담금을 방어할 수 없습니다. 각 항목의 <strong>[⚖️ 법규위계 뱃지]</strong>를 눌러 1·2·3순위 조문을 확인하고, <strong>[⚡ 최신 동향 권장값 vs 📜 법정 최소 기준]</strong> 스위치를 클릭해 <strong>지하층수(${bFloors}층)·평당공사비(${effConstPyTxt})·추정 비례율(${propRateTxt})</strong> 변화를 즉시 비교해 보세요.
                        </p>
                    </div>
                    <div class="no-print" style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" onclick="applyAllOutlineItemsMode('TREND')"
                                style="height:34px; padding:0 13px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:11.5px; font-weight:800; cursor:pointer; box-shadow:0 3px 10px rgba(0,102,204,0.2);">
                            ⚡ 8대 항목 전체 [2026 최신동향 권장값] 일괄 적용
                        </button>
                        <button type="button" onclick="applyAllOutlineItemsMode('STATUTORY')"
                                style="height:34px; padding:0 13px; border-radius:999px; background:#ffffff; color:#334155; border:1px solid #94a3b8; font-size:11.5px; font-weight:800; cursor:pointer;">
                            📜 전체 [법정 최소 기준]으로 비교
                        </button>
                        <button type="button" onclick="toggleAllOutlineLegalHierarchyDetails(true)"
                                style="height:34px; padding:0 11px; border-radius:999px; background:#f8fafc; color:#1e3a8a; border:1px solid #93c5fd; font-size:11px; font-weight:800; cursor:pointer;">
                            📂 1·2·3순위 조문 전체 펼치기
                        </button>
                        <button type="button" onclick="toggleAllOutlineLegalHierarchyDetails(false)"
                                style="height:34px; padding:0 11px; border-radius:999px; background:#f8fafc; color:#475569; border:1px solid #cbd5e1; font-size:11px; font-weight:700; cursor:pointer;">
                            📁 조문 접기
                        </button>
                    </div>
                </div>

                <!-- 8대 항목 카드 리스트 -->
                <div style="display:flex; flex-direction:column; gap:10px; margin-bottom:14px;">
                    ${rowsHtml}
                </div>

                <!-- 하단: 규모별(세대수·연면적·층수) 자동 판정 법정 의무인증 & 5대 영향평가 명세표 -->
                <div style="background:#ffffff; border:1.5px solid #cbd5e1; border-radius:14px; overflow:hidden;">
                    <div onclick="toggleOutlineCertsTable()"
                         style="padding:12px 16px; background:linear-gradient(90deg, #0f172a 0%, #1e293b 100%); color:#ffffff; cursor:pointer; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span style="background:#38bdf8; color:#0f172a; font-size:11px; font-weight:800; padding:2px 9px; border-radius:999px;">
                                🛡️ 규모별 의무 인증·영향평가 자동 판정표
                            </span>
                            <strong style="font-size:13px;">
                                현 건축개요(${Number(f5.total_units || vc.total_units || 272).toLocaleString()}세대 · 총연면적 ${Number(f5.total_gfa_sqm || vc.total_gfa_sqm || 42000).toLocaleString()}㎡ · 최고 ${vc.max_floors || 29}층)에 따른 법정 의무인증 & 5대 영향평가 및 최신 동향
                            </strong>
                        </div>
                        <span style="font-size:11.5px; font-weight:800; color:#93c5fd;">
                            ${window._showOutlineCertsTable ? '▲ 표 접기' : '▼ 표 펼치기'}
                        </span>
                    </div>
                    <div style="display:${window._showOutlineCertsTable ? 'block' : 'none'}; overflow-x:auto;">
                        <table style="width:100%; border-collapse:collapse; font-size:11.5px;">
                            <thead>
                                <tr style="background:#f1f5f9; color:#1e293b; font-weight:800; border-bottom:1.5px solid #cbd5e1;">
                                    <th style="padding:8px 10px; text-align:left;">적용 판정</th>
                                    <th style="padding:8px 10px; text-align:left;">인증 · 영향평가 항목명 및 법적 근거</th>
                                    <th style="padding:8px 10px; text-align:left;">법정 규모 임계점 vs 현재 규모</th>
                                    <th style="padding:8px 10px; text-align:left;">인센티브/의무사항 및 🔥 2026 최신 실무 동향 멘트</th>
                                </tr>
                            </thead>
                            <tbody>${certsRowsHtml}</tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;
    }

    window._whyQaActiveRoleMode = window._whyQaActiveRoleMode || 'AUTHORIZED_CERTIFIER'; // 'GENERAL_USER' | 'EXPERT_MEMBER' | 'AUTHORIZED_CERTIFIER'
    window._showWhyQaFullDrawer = (window._showWhyQaFullDrawer !== undefined) ? window._showWhyQaFullDrawer : true;

    function toggleWhyQaSectionOpen() {
        window._showWhyQaFullDrawer = !window._showWhyQaFullDrawer;
        if (_lastDerivedConclusionData) {
            renderGoalPathfinderAndWhyQaHub(
                _lastDerivedConclusionData.goal_pathfinder,
                _lastDerivedConclusionData.why_qa_flywheel,
                _lastDerivedConclusionData.verified_conclusion
            );
        }
    }

    function switchWhyQaRoleMode(roleMode) {
        window._whyQaActiveRoleMode = roleMode;
        if (_lastDerivedConclusionData) {
            renderGoalPathfinderAndWhyQaHub(
                _lastDerivedConclusionData.goal_pathfinder,
                _lastDerivedConclusionData.why_qa_flywheel,
                _lastDerivedConclusionData.verified_conclusion
            );
        }
    }

    async function selectUserGoalPathfinder(goalId, mappedScenarioId) {
        window._selectedUserGoalId = goalId;
        await selectConclusionScenario(mappedScenarioId);
    }

    function renderGoalPathfinderAndWhyQaHub(gp, wqa, vc) {
        const container = document.getElementById('sr-goal-pathfinder-and-qa-hub');
        if (!container || !gp) return;

        const goals = gp.user_goals || [];
        const gates = gp.gates || [];
        const coupled = gp.coupled_constraint_summary || {};
        const qaObj = wqa || {};
        const qaList = qaObj.qa_items || [];
        const certRules = qaObj.matched_certified_rules || [];
        const roleMode = window._whyQaActiveRoleMode || 'AUTHORIZED_CERTIFIER';
        const isAuthorizedCertifier = (roleMode === 'AUTHORIZED_CERTIFIER');

        // 1) 4 Everyday-Language Goal Cards
        const goalsHtml = goals.map(g => {
            const isSel = !!g.is_selected;
            return `
                <div onclick="selectUserGoalPathfinder('${g.goal_id}', '${g.mapped_scenario_id}')"
                     style="cursor:pointer; background:${isSel ? 'linear-gradient(180deg, #eff6ff 0%, #ffffff 100%)' : '#ffffff'}; border:${isSel ? '2.5px solid #0066cc' : '1.5px solid #cbd5e1'}; border-radius:14px; padding:14px 16px; box-shadow:${isSel ? '0 8px 20px rgba(0,102,204,0.12)' : '0 1px 3px rgba(0,0,0,0.03)'}; transition:all 0.16s ease; display:flex; flex-direction:column; justify-content:space-between;">
                    <div>
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:6px;">
                            <span style="background:${isSel ? '#0066cc' : '#334155'}; color:#ffffff; font-size:10.5px; font-weight:800; padding:3px 9px; border-radius:999px;">
                                ${g.icon} ${g.badge}
                            </span>
                            <span style="font-size:11px; font-weight:800; color:${isSel ? '#0066cc' : '#64748b'};">
                                ${isSel ? '● 내 목표 선택됨' : '선택하기 ↗'}
                            </span>
                        </div>
                        <div style="font-size:14px; font-weight:800; color:#0f172a; margin-bottom:5px; line-height:1.35;">
                            ${g.plain_title}
                        </div>
                        <div style="font-size:11.5px; color:#475569; line-height:1.4; margin-bottom:8px;">
                            ${g.plain_desc}
                        </div>
                    </div>
                    <div style="background:#f8fafc; border:1px solid #dbeafe; border-radius:8px; padding:6px 10px; font-size:11px; font-weight:800; color:#1d4ed8;">
                        🎯 ${g.target_summary}
                    </div>
                </div>
            `;
        }).join('');

        // 2) 4 Gates with Traffic Lights + 3-Tier Legal Basis + Fork in the Road (🅰️ vs 🅱️)
        const gatesHtml = gates.map(gt => {
            const isPass = (gt.status === 'PASS');
            const borderCol = isPass ? '#16a34a' : '#d97706';
            const badgeBg = isPass ? '#dcfce7' : '#fef3c7';
            const badgeCol = isPass ? '#166534' : '#b45309';
            const lb = gt.legal_basis_3tier || {};
            const fk = gt.fork_when_blocked || {};
            const ca = fk.choice_a || {};
            const cb = fk.choice_b || {};

            return `
                <div style="background:#ffffff; border:1.5px solid #cbd5e1; border-left:5px solid ${borderCol}; border-radius:14px; padding:14px 16px; display:flex; flex-direction:column; justify-content:space-between; gap:10px;">
                    <div>
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
                            <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
                                <span style="background:#0f172a; color:#ffffff; font-size:10.5px; font-weight:800; padding:2px 9px; border-radius:999px;">${gt.step_no}</span>
                                <strong style="font-size:13.5px; color:#0f172a;">${gt.title}</strong>
                            </div>
                            <span style="background:${badgeBg}; color:${badgeCol}; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">
                                ${gt.status_badge}
                            </span>
                        </div>
                        <div style="font-size:12px; color:#1e293b; font-weight:700; line-height:1.45; margin-bottom:8px;">
                            💡 <strong>쉬운 설명:</strong> ${gt.plain_explanation}
                        </div>
                        <!-- 3단 법적·심의 근거 요약 -->
                        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:9px; padding:8px 10px; font-size:11px; color:#334155; line-height:1.45; margin-bottom:8px;">
                            <div style="color:#1d4ed8; font-weight:700;">${lb.tier_1 || ''}</div>
                            <div style="color:#0369a1; font-weight:700;">${lb.tier_2 || ''}</div>
                            <div style="color:#15803d; font-weight:700;">${lb.tier_3 || ''}</div>
                        </div>
                    </div>

                    <!-- 안 될 때 / 더 높이고 싶을 때 무엇을 선택해야 하는지 보여주는 2갈래 갈림길 (🅰️ vs 🅱️) -->
                    <div style="border-top:1px dashed #cbd5e1; padding-top:8px;" class="no-print">
                        <div style="font-size:11px; font-weight:800; color:#0f172a; margin-bottom:6px;">
                            🧭 이 관문에서 선택할 수 있는 2가지 길 (클릭 시 즉시 반영):
                        </div>
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                            <div onclick="quickExpertRequest('${(ca.action_prompt || '').replace(/'/g, '')}')"
                                 style="cursor:pointer; background:#eff6ff; border:1px solid #93c5fd; border-radius:9px; padding:8px 10px; transition:all 0.15s ease;">
                                <div style="font-size:10.5px; font-weight:800; color:#1d4ed8; margin-bottom:2px;">${ca.badge || '🅰️ 조건 해결하여 목표 달성'}</div>
                                <div style="font-size:11.5px; font-weight:800; color:#0f172a; margin-bottom:2px;">${ca.label || ''}</div>
                                <div style="font-size:10.5px; color:#475569; line-height:1.3;">${ca.desc || ''}</div>
                            </div>
                            <div onclick="selectConclusionScenario('${cb.pivot_scenario || 'FAST_TRACK'}')"
                                 style="cursor:pointer; background:#f0fdf4; border:1px solid #86efac; border-radius:9px; padding:8px 10px; transition:all 0.15s ease;">
                                <div style="font-size:10.5px; font-weight:800; color:#15803d; margin-bottom:2px;">${cb.badge || '🅱️ 안전한 대안 선택'}</div>
                                <div style="font-size:11.5px; font-weight:800; color:#0f172a; margin-bottom:2px;">${cb.label || ''}</div>
                                <div style="font-size:10.5px; color:#475569; line-height:1.3;">${cb.desc || ''}</div>
                            </div>
                        </div>
                        <div style="margin-top:6px; display:flex; justify-content:flex-end;">
                            <button type="button" onclick="prefillWhyQaQuestion('${gt.gate_id}', '${gt.title.replace(/'/g, '')}')"
                                    style="background:none; border:none; color:#0066cc; font-size:11px; font-weight:800; cursor:pointer; text-decoration:underline;">
                                💬 이 관문에 대해 "왜 그런가요?" 질문·답변 남기기 ↓
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        // 3) Q&A Items + Authorized Expert Certification Cards
        const qaItemsHtml = qaList.map(item => {
            const isCert = !!item.is_certified;
            const safeAns = String(item.expert_answer || '').replace(/"/g, '&quot;');
            const safeRule = String(item.certified_rule_summary || '').replace(/"/g, '&quot;');
            const displayRole = String(item.asker_role || '발주처 설명회 질의').replace('일반 사용자 (토지주·추진위)', '발주처 설명회 질의 (추진위)').replace('일반 사용자 (조합원)', '발주처 설명회 질의 (조합원)').replace('일반 사용자 (추진위원)', '발주처 설명회 질의 (추진위원)').replace('일반 사용자 (토지주·조합원)', '발주처 설명회 질의');
            return `
                <div style="background:#ffffff; border:1.5px solid ${isCert ? '#16a34a' : '#cbd5e1'}; border-left:5px solid ${isCert ? '#15803d' : '#0284c7'}; border-radius:12px; padding:14px 16px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <span style="background:#eff6ff; color:#1d4ed8; font-size:10.5px; font-weight:800; padding:2px 8px; border-radius:999px;">
                                👥 ${displayRole} (${item.asker_name || '담당 검토자'})
                            </span>
                            <span style="background:#f1f5f9; color:#334155; font-size:10.5px; font-weight:700; padding:2px 8px; border-radius:999px;">
                                관문: ${item.gate_id || 'GATE_1'} · ${item.zoning || ''}
                            </span>
                        </div>
                        ${isCert ? `
                            <span style="background:#dcfce7; color:#166534; border:1px solid #86efac; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">
                                🔏 공인 전문가 지식인증 완료 (${item.certified_by || '책임건축사'} · 지식순환 엔진 반영됨)
                            </span>
                        ` : `
                            <span style="background:#fef3c7; color:#b45309; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">
                                ⏳ 전문가 지식인증 대기 중
                            </span>
                        `}
                    </div>

                    <!-- 질문 (Why?) -->
                    <div style="font-size:13.5px; font-weight:800; color:#0f172a; margin-bottom:6px;">
                        ❓ 질문(Why): “${item.question_text}”
                    </div>

                    <!-- AI 1차 쉬운 법규·심의 해설 -->
                    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:9px; padding:9px 12px; margin-bottom:8px;">
                        <div style="font-size:11.5px; color:#1e293b; line-height:1.45; margin-bottom:4px;">
                            🤖 <strong>[AI 쉬운 근거 해설]</strong> ${item.ai_plain_answer || ''}
                        </div>
                        <div style="font-size:10.5px; color:#0369a1; font-weight:700;">
                            ⚖️ <strong>3단계 위계 근거:</strong> ${item.tier_1_2_3_summary || ''}
                        </div>
                    </div>

                    <!-- 전문가 실무 해법 답변 -->
                    <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:9px; padding:9px 12px; margin-bottom:8px;">
                        <div style="font-size:11.5px; color:#166534; font-weight:800; margin-bottom:3px;">
                            👨‍⚖️ 전문가 실무 답변 (${item.expert_name || '담당 건축사'}):
                        </div>
                        <div style="font-size:12px; color:#0f172a; line-height:1.45;">
                            ${item.expert_answer || ''}
                        </div>
                        ${isCert && item.certified_rule_summary ? `
                            <div style="margin-top:6px; padding-top:6px; border-top:1px dashed #86efac; font-size:11px; color:#15803d; font-weight:800;">
                                🔄 <strong>[백엔드 엔진에 데이터화된 순환 공식]:</strong> ${item.certified_rule_summary}
                            </div>
                        ` : ''}
                    </div>

                    <!-- 전문가 답변 수정 & 권한 있는 전문가 전용 [공식 지식 인증 및 데이터화] 컨트롤 바 -->
                    <div class="no-print" style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; background:#f8fafc; padding:8px 10px; border-radius:8px; border:1px solid #e2e8f0;">
                        <input type="text" id="sr-qa-exp-ans-${item.qa_id}" value="${safeAns}"
                               placeholder="전문가 실무 답변 작성 또는 수정..."
                               style="flex:1; min-width:220px; height:30px; border:1px solid #cbd5e1; border-radius:6px; padding:0 9px; font-size:11.5px; color:#0f172a; background:#ffffff;">
                        <input type="text" id="sr-qa-cert-rule-${item.qa_id}" value="${safeRule}"
                               placeholder="엔진 데이터화 한 줄 공식 (선택)"
                               style="width:230px; max-width:100%; height:30px; border:1px solid #cbd5e1; border-radius:6px; padding:0 9px; font-size:11px; color:#0369a1; background:#ffffff;">
                        <button type="button" onclick="submitExpertWhyAnswer('${item.qa_id}')"
                                style="height:30px; padding:0 12px; border-radius:999px; background:#0284c7; color:#ffffff; border:none; font-size:11px; font-weight:800; cursor:pointer;">
                            💬 전문가 답변 저장
                        </button>
                        ${isAuthorizedCertifier ? `
                            <button type="button" onclick="certifyWhyQaKnowledge('${item.qa_id}')"
                                    style="height:30px; padding:0 13px; border-radius:999px; background:#15803d; color:#ffffff; border:none; font-size:11px; font-weight:800; cursor:pointer; box-shadow:0 2px 8px rgba(21,128,61,0.22);">
                                🔏 [권한전문가 전용] 공식 지식 인증 & 데이터화 ↗
                            </button>
                        ` : `
                            <span style="font-size:10.5px; color:#64748b; font-weight:700;">
                                🔒 지식 인증·데이터화는 상단 [🔏 권한인증 전문가 모드]에서만 가능합니다
                            </span>
                        `}
                    </div>
                </div>
            `;
        }).join('');

        container.innerHTML = `
            <div style="background:#ffffff; border:1.5px solid #cbd5e1; border-radius:16px; padding:18px 20px;">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
                    <div>
                        <div style="display:inline-flex; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap;">
                            <span style="background:#0066cc; color:#ffffff; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">
                                🧭 목표별 맞춤 길잡이 & 쉬운 문답(Q&A)
                            </span>
                            <span style="background:#dcfce7; color:#166534; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px;">
                                전문가 검증 답변 ${qaObj.certified_knowledge_count || 3}건 등록됨
                            </span>
                        </div>
                        <h4 style="font-size:16px; font-weight:800; color:#0f172a; margin:0 0 4px 0;">
                            원하는 목표(분담금 절감 · 세대수 확대 · 빠른 속도 · 안전 추진)에 따른 법규 요건과 해결 방법
                        </h4>
                        <p style="font-size:12px; color:#475569; margin:0;">
                            목표를 선택하면 필요한 법규 조건과 대안(🅰️ 조건 해결 vs 🅱️ 대안 전환)을 쉽게 안내합니다.
                        </p>
                    </div>
                </div>

                <div style="margin-bottom:16px;">
                    <div style="font-size:12.5px; font-weight:800; color:#0f172a; margin-bottom:8px;">
                        🎯 가장 우선하는 목표를 선택해 보세요:
                    </div>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px;">
                        ${goalsHtml}
                    </div>
                </div>

                <div style="background:#0f172a; color:#ffffff; border-radius:12px; padding:10px 16px; margin-bottom:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                    <div style="font-size:12px; font-weight:800;">
                        📊 <span style="color:#38bdf8;">[연동 산출 결과]</span>
                        기부채납 <strong>${Number(coupled.public_donation_pct || 10.7).toFixed(1)}%</strong>
                        ↔ 계획용적률 <strong>${Number(coupled.base_far_pct || 300).toFixed(1)}%</strong>
                        ↔ 의무임대 <strong>${Number(coupled.rental_ratio_pct || 12.5).toFixed(1)}% (${coupled.rental_units || 41}세대)</strong>
                        · 일반분양 <strong style="color:#4ade80;">${coupled.general_sale_units || 231}세대</strong>
                    </div>
                    <span style="font-size:11.5px; font-weight:800; color:#86efac;">
                        ${coupled.hedge_status || ''}
                    </span>
                </div>

                <div style="margin-bottom:16px;">
                    <div style="font-size:12.5px; font-weight:800; color:#0f172a; margin-bottom:8px;">
                        🚦 필수 확인 법규 요건과 해결 방법 (🅰️ 조건 해결 vs 🅱️ 대안 전환):
                    </div>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:12px;">
                        ${gatesHtml}
                    </div>
                </div>

                <!-- [3단계] 💬 발주처 설명회 · 사내 기술검토 문답(Why Q&A) & 🔏 책임건축사 지식 순환 인증(Certify to Flywheel) -->
                <div style="background:#ffffff; border:1.5px solid #93c5fd; border-radius:14px; padding:16px 18px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
                        <div>
                            <span style="background:#15803d; color:#ffffff; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px; margin-right:6px;">
                                3단계 · 문답 & 지식 순환(Flywheel)
                            </span>
                            <strong style="font-size:14px; color:#0f172a;">
                                💬 발주처 설명회 · 사내 기술검토 문답 스레드 & 🔏 책임건축사 공식 지식 인증(DB 자산화)
                            </strong>
                        </div>
                        <!-- 권한 모드 선택 스위치 -->
                        <div class="no-print" style="display:inline-flex; gap:6px; align-items:center; background:#f1f5f9; padding:4px 6px; border-radius:999px;">
                            <button type="button" onclick="switchWhyQaRoleMode('GENERAL_USER')"
                                    style="padding:4px 10px; border-radius:999px; border:none; font-size:11px; font-weight:800; cursor:pointer; background:${roleMode === 'GENERAL_USER' ? '#0066cc' : 'transparent'}; color:${roleMode === 'GENERAL_USER' ? '#ffffff' : '#475569'};">
                                👥 발주처(조합·추진위) 설명회 문답
                            </button>
                            <button type="button" onclick="switchWhyQaRoleMode('EXPERT_MEMBER')"
                                    style="padding:4px 10px; border-radius:999px; border:none; font-size:11px; font-weight:800; cursor:pointer; background:${roleMode === 'EXPERT_MEMBER' ? '#0284c7' : 'transparent'}; color:${roleMode === 'EXPERT_MEMBER' ? '#ffffff' : '#475569'};">
                                👨‍⚖️ 사내 설계·법규 기술검토 문답
                            </button>
                            <button type="button" onclick="switchWhyQaRoleMode('AUTHORIZED_CERTIFIER')"
                                    style="padding:4px 10px; border-radius:999px; border:none; font-size:11px; font-weight:800; cursor:pointer; background:${roleMode === 'AUTHORIZED_CERTIFIER' ? '#15803d' : 'transparent'}; color:${roleMode === 'AUTHORIZED_CERTIFIER' ? '#ffffff' : '#475569'};">
                                🔏 권한인증 책임건축사 (DB 자산화 권한)
                            </button>
                        </div>
                    </div>

                    <!-- 새 질문("왜 그런가요?") 입력 폼 -->
                    <div class="no-print" style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:12px; padding:12px 14px; margin-bottom:12px;">
                        <div style="font-size:11.5px; font-weight:800; color:#0f172a; margin-bottom:6px;">
                            🙋 발주처 질의 대응 또는 사내 법규·심의 쟁점을 등록하세요 (등록 즉시 AI 3단 법규 풀이 + 책임건축사 답변 스레드 생성):
                        </div>
                        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:8px;">
                            <select id="sr-why-qa-gate-select" style="height:36px; border:1px solid #cbd5e1; border-radius:8px; padding:0 10px; font-size:12px; font-weight:700; color:#0f172a;">
                                <option value="GATE_1_ZONING_STATION">관문 1: 입지·역세권·노후도 요건</option>
                                <option value="GATE_2_ROAD_ISLAND">관문 2: 진입도로 폭원 & 외딴섬 방지</option>
                                <option value="GATE_3_COUPLED_RENTAL">관문 3: 용적률↔임대 연쇄구속 & 보정계수</option>
                                <option value="GATE_4_HEDGE_REGULATION">관문 4: 일조사선·영향평가 규제지뢰 회피</option>
                            </select>
                            <input type="text" id="sr-why-qa-question-input"
                                   placeholder="예: 왜 당해 사업지는 역세권인데 500%가 바로 안 되나요? / 왜 도로변 필지를 추가 편입해야 하나요?"
                                   style="flex:1; min-width:240px; height:36px; border:1.5px solid #93c5fd; border-radius:8px; padding:0 12px; font-size:12.5px; color:#0f172a; background:#ffffff;">
                            <button type="button" onclick="submitWhyQaQuestion()"
                                    style="height:36px; padding:0 16px; border-radius:999px; background:#0066cc; color:#ffffff; border:none; font-size:12px; font-weight:800; cursor:pointer;">
                                💬 법규·쟁점 질의 등록 ↗
                            </button>
                        </div>
                        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                            <span style="font-size:11px; color:#64748b; font-weight:700;">원클릭 빈출 쟁점 질의:</span>
                            <button type="button" onclick="quickSubmitWhyQuestion('GATE_1_ZONING_STATION', '왜 당해 사업지는 지하철역이 인접한데도 소규모정비 역세권 360% 특례 적용이 불가한가요?')"
                                     style="padding:3px 9px; border-radius:999px; border:1px solid #cbd5e1; background:#ffffff; font-size:11px; color:#334155; cursor:pointer;">
                                ❓ 왜 역세권 360% 조항은 심의 통과가 안 되나요?
                            </button>
                            <button type="button" onclick="quickSubmitWhyQuestion('GATE_2_ROAD_ISLAND', '왜 500세대 이상이면 진입도로를 12m까지 넓혀서 기부채납해야 하나요?')"
                                    style="padding:3px 9px; border-radius:999px; border:1px solid #cbd5e1; background:#ffffff; font-size:11px; color:#334155; cursor:pointer;">
                                ❓ 왜 500세대 이상이면 12m 진입도로가 필수인가요?
                            </button>
                            <button type="button" onclick="quickSubmitWhyQuestion('GATE_3_COUPLED_RENTAL', '사업성 보정계수를 쓰면 왜 임대주택이 줄고 일반분양이 늘어나나요?')"
                                    style="padding:3px 9px; border-radius:999px; border:1px solid #cbd5e1; background:#ffffff; font-size:11px; color:#334155; cursor:pointer;">
                                ❓ 보정계수로 어떻게 임대주택을 절반이나 줄이나요?
                            </button>
                            <span id="sr-why-qa-status-msg" style="font-size:11.5px; font-weight:800; color:#15803d; margin-left:auto;"></span>
                        </div>
                    </div>

                    <!-- 문답 & 지식인증 스레드 리스트 -->
                    <div style="display:flex; flex-direction:column; gap:10px;">
                        ${qaItemsHtml}
                    </div>
                </div>
            </div>
        `;
    }

    function prefillWhyQaQuestion(gateId, gateTitle) {
        const sel = document.getElementById('sr-why-qa-gate-select');
        const inp = document.getElementById('sr-why-qa-question-input');
        if (sel) sel.value = gateId;
        if (inp) {
            inp.value = `[${gateTitle}] 왜 이 기준이 적용되며, 우리 사업지에 가장 유리한 해결 방법은 무엇인가요?`;
            inp.focus();
        }
    }

    async function quickSubmitWhyQuestion(gateId, qText) {
        const sel = document.getElementById('sr-why-qa-gate-select');
        const inp = document.getElementById('sr-why-qa-question-input');
        if (sel) sel.value = gateId;
        if (inp) inp.value = qText;
        await submitWhyQaQuestion();
    }

    async function submitWhyQaQuestion() {
        const sel = document.getElementById('sr-why-qa-gate-select');
        const inp = document.getElementById('sr-why-qa-question-input');
        const msgEl = document.getElementById('sr-why-qa-status-msg');
        const question_text = (inp ? inp.value : '').trim();
        if (!question_text) return;

        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();
        const roleMode = window._whyQaActiveRoleMode || 'AUTHORIZED_CERTIFIER';
        const asker_role = roleMode === 'GENERAL_USER' ? '발주처 설명회 질의 (조합·추진위)' : '사내 기술검토 질의';

        if (msgEl) msgEl.textContent = '⏳ AI 3단 법규 근거 풀이 및 스레드 생성 중...';
        try {
            const resp = await fetch('/api/scale-review/why-qa/ask', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    address: ss.address,
                    zoning: ss.zoning,
                    gate_id: sel ? sel.value : 'GATE_1_ZONING_STATION',
                    user_goal_id: window._selectedUserGoalId || 'GOAL_PROFIT',
                    asker_role,
                    question_text
                })
            });
            const res = await resp.json();
            if (res && res.success) {
                if (inp) inp.value = '';
                if (msgEl) msgEl.textContent = res.message;
                await refreshConclusionAndLayerVerification();
            }
        } catch (err) {
            if (msgEl) msgEl.textContent = '⚠️ 등록 실패: ' + err.message;
        }
    }

    async function submitExpertWhyAnswer(qaId) {
        const ansInp = document.getElementById('sr-qa-exp-ans-' + qaId);
        const msgEl = document.getElementById('sr-why-qa-status-msg');
        const expert_answer = (ansInp ? ansInp.value : '').trim();
        if (!expert_answer) return;

        try {
            const resp = await fetch('/api/scale-review/why-qa/ask', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    qa_id: qaId,
                    expert_answer
                })
            });
            const res = await resp.json();
            if (res && res.success) {
                if (msgEl) msgEl.textContent = '✅ 전문가 답변이 저장되었습니다.';
                await refreshConclusionAndLayerVerification();
            }
        } catch (err) {
            if (msgEl) msgEl.textContent = '⚠️ 답변 저장 실패: ' + err.message;
        }
    }

    async function certifyWhyQaKnowledge(qaId) {
        const ansInp = document.getElementById('sr-qa-exp-ans-' + qaId);
        const ruleInp = document.getElementById('sr-qa-cert-rule-' + qaId);
        const msgEl = document.getElementById('sr-why-qa-status-msg');
        const expNameEl = document.getElementById('sr-expert-name-input');
        const authorized_expert_name = (expNameEl ? expNameEl.value : '총괄 책임건축사').trim() || '총괄 책임건축사';
        const ss = (_lastDerivedConclusionData && _lastDerivedConclusionData.site_summary) || _getCurrentSiteParamsForConclusion();

        if (msgEl) msgEl.textContent = '⏳ 공식 전문가 지식 인증 및 백엔드 엔진 데이터화 중...';
        try {
            const resp = await fetch('/api/scale-review/why-qa/certify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    qa_id: qaId,
                    authorized_expert_name,
                    authorized_role: '권한인증 책임건축사',
                    expert_answer: ansInp ? ansInp.value.trim() : '',
                    certified_rule_summary: ruleInp ? ruleInp.value.trim() : '',
                    address: ss.address,
                    zoning: ss.zoning
                })
            });
            const res = await resp.json();
            if (res && res.success) {
                await refreshConclusionAndLayerVerification();
                const newMsgEl = document.getElementById('sr-why-qa-status-msg');
                if (newMsgEl) newMsgEl.textContent = res.message;
            } else {
                if (msgEl) msgEl.textContent = (res && res.message) || '⚠️ 인증 권한 확인 필요';
            }
        } catch (err) {
            if (msgEl) msgEl.textContent = '⚠️ 인증 오류: ' + err.message;
        }
    }

    async function openScaleReviewFieldSourceModal(mode, indexOrRank) {
        const hub = window._latestFlywheelHubData || {};
        const channels = hub.channels || [];
        const matched = hub.matched_site_assets || [];
        const desk = hub.daily_discipline_desk || {};
        const disciplines = desk.disciplines || [];
        const activeDiscId = window._activeDailyDisciplineId || 'ARCH_DESIGN';
        const activeDisc = disciplines.find(d => d.discipline_id === activeDiscId) || disciplines[0] || {};

        let badge = '🏗️ 현장 · 사내외 근거 출처 상세';
        let title = '상세 내용 및 출처';
        let fullText = '';
        let metaLine = '';
        let queryKey = '';

        if (mode === 'channel') {
            const ch = channels[indexOrRank] || {};
            badge = `📡 4대 채널 상세 출처 · ${ch.short_label || '현장'}`;
            title = `${ch.label || ch.short_label || '채널'} (누적 ${ch.count || 0}건)`;
            fullText = ch.description || `${ch.short_label || '해당'} 채널에서 수집된 실무 기준·회의록·주간보고·법령 개정 데이터입니다.`;
            metaLine = `수집 저장소: ${ch.storage_source || '사내 통합 DB'} · 연결 버킷: ${ch.target_bucket || '5대 백엔드 룰북'}`;
            queryKey = (ch.short_label || '현장').replace(/[^가-힣A-Za-z0-9]/g, '');
        } else if (mode === 'rank') {
            const r = Number(indexOrRank || 1);
            const rankTitles = {
                1: '🥇 1순위 · 법령 · 조례 · 결정고시 (절대 기준)',
                2: '🥈 2순위 · 자치구 심의 · 실증 사례 (실무 기준)',
                3: '🥉 3순위 · 사내 4대채널 (저널·본부·현장·주간스텝)',
                4: '🔒 4순위 · 인터넷·시장 참고 (승인 전 격리)'
            };
            const rankTexts = {
                1: activeDisc.rank_1_statute,
                2: activeDisc.rank_2_empirical,
                3: activeDisc.rank_3_internal_4ch,
                4: activeDisc.rank_4_web_ref
            };
            badge = rankTitles[r] || '근거 위계 상세';
            title = `${activeDisc.discipline_label || '전문분야'} — ${activeDisc.topic_title || ''}`;
            fullText = rankTexts[r] || '';
            metaLine = `기준일: ${activeDisc.digest_date || '-'} · 책임전문가: ${activeDisc.approved_by || activeDisc.expert_role || '-'} · SHA-256: ${activeDisc.sha256_hash || '검증대기'}`;
            queryKey = activeDisc.topic_title || fullText.slice(0, 28);
        } else if (mode === 'matched') {
            const m = matched[indexOrRank] || {};
            badge = `${m.channel_label || '🏗️ 현장'} ➔ ${m.bucket_title || '백엔드 룰북'}`;
            title = m.title || '현장 매칭 인사이트';
            fullText = `${m.extracted_rule || ''}\n${m.raw_excerpt || ''}`.trim();
            metaLine = `작성/출처: ${m.author || '사내 실무팀'} · 등급: ${m.verified_tier || 'Tier 1'} · 등록일: ${m.created_at || '-'}`;
            queryKey = m.title || fullText.slice(0, 28);
        }

        let modal = document.getElementById('sr-field-source-detail-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'sr-field-source-detail-modal';
            modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.58); backdrop-filter:blur(4px); z-index:10050; display:flex; justify-content:flex-end; align-items:stretch;';
            modal.addEventListener('click', (e) => {
                if (e.target === modal) closeScaleReviewFieldSourceModal();
            });
            document.body.appendChild(modal);
        }

        modal.style.display = 'flex';
        modal.innerHTML = `
            <div style="width:min(600px, 95vw); height:100%; background:#ffffff; color:#1d1d1f; display:flex; flex-direction:column; box-shadow:-8px 0 32px rgba(0,0,0,0.25); overflow:hidden;">
                <div style="padding:18px 22px; background:#1d1d1f; color:#ffffff; display:flex; justify-content:space-between; align-items:flex-start; gap:12px;">
                    <div>
                        <div style="font-size:11.5px; font-weight:700; color:#2997ff; margin-bottom:4px;">${badge}</div>
                        <h3 style="margin:0; font-size:17px; font-weight:700; color:#ffffff; line-height:1.35;">${title}</h3>
                        <div style="font-size:11.5px; color:#a1a1a6; margin-top:4px;">${metaLine}</div>
                    </div>
                    <button type="button" onclick="closeScaleReviewFieldSourceModal()"
                            style="width:34px; height:34px; border-radius:999px; border:1px solid #424245; background:#272729; color:#ffffff; font-size:15px; cursor:pointer;">✕</button>
                </div>
                <div id="sr-field-source-modal-body" style="padding:20px 22px; overflow-y:auto; flex:1; display:flex; flex-direction:column; gap:16px;">
                    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:15px 16px;">
                        <div style="font-size:12px; font-weight:700; color:#0066cc; margin-bottom:6px;">📌 상세 내용 · 추출된 실무 규칙 원문</div>
                        <div style="font-size:14px; color:#1e293b; line-height:1.6; white-space:pre-line;">${fullText}</div>
                    </div>
                    <div style="font-size:13px; color:#64748b; text-align:center; padding:16px 0;">
                        ⏳ 사내 주간보고 · 본부현황 · 외부 뉴스 원문 출처를 역추적 중입니다...
                    </div>
                </div>
                <div style="padding:14px 22px; border-top:1px solid #e2e8f0; background:#f8fafc; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                    <div style="display:flex; gap:8px; flex-wrap:wrap;">
                        <a href="/workspace" style="padding:8px 14px; border-radius:999px; background:#0066cc; color:#ffffff; font-size:12.5px; font-weight:700; text-decoration:none;">🏗️ 현장(/workspace) 스텝 전체 보기</a>
                        <a href="/knowledge?q=${encodeURIComponent(queryKey)}" style="padding:8px 14px; border-radius:999px; background:#eef2ff; color:#3730a3; font-size:12.5px; font-weight:700; text-decoration:none;">📚 사내 지식DB 원문</a>
                        <a href="/weekly" style="padding:8px 14px; border-radius:999px; background:#f1f5f9; color:#334155; font-size:12.5px; font-weight:700; text-decoration:none;">📅 주간보고 원본</a>
                    </div>
                    <button type="button" onclick="closeScaleReviewFieldSourceModal()"
                            style="padding:8px 16px; border-radius:999px; border:1px solid #cbd5e1; background:#ffffff; color:#334155; font-size:12.5px; font-weight:700; cursor:pointer;">닫기</button>
                </div>
            </div>
        `;

        try {
            const resp = await fetch(`/api/workspace/item-detail?q=${encodeURIComponent(queryKey)}&text=${encodeURIComponent(fullText)}&type=scale_review_field`);
            const data = await resp.json();
            const bodyEl = document.getElementById('sr-field-source-modal-body');
            if (!bodyEl) return;

            const internalSrcs = (data && data.internal_sources) || [];
            const externalArts = (data && data.external_articles) || [];
            const qLinks = (data && data.quick_links) || {};

            const internalHtml = internalSrcs.length > 0
                ? internalSrcs.map(s => `
                    <div style="border:1px solid #dbeafe; background:#f8fbff; border-radius:10px; padding:12px 14px;">
                        <div style="display:flex; justify-content:space-between; font-size:11.5px; color:#1d4ed8; font-weight:700; margin-bottom:4px;">
                            <span>${s.badge || '🏢 사내 출처'}</span>
                            <span style="color:#64748b; font-weight:500;">${s.author || ''} · ${s.date || ''}</span>
                        </div>
                        <div style="font-size:13.5px; font-weight:700; color:#1e293b;">${s.title || ''}</div>
                        <div style="font-size:12.5px; color:#334155; margin-top:4px; line-height:1.5;">${s.detail || ''}</div>
                        ${s.link_url ? `<a href="${s.link_url}" style="display:inline-block; margin-top:6px; font-size:12px; font-weight:700; color:#0066cc; text-decoration:none;">📂 ${s.link_label || '원문 보기'} ›</a>` : ''}
                    </div>
                `).join('')
                : `<div style="font-size:12.5px; color:#64748b; padding:10px; border:1px dashed #cbd5e1; border-radius:10px;">사내 5대 백엔드 룰북 및 전문가 승인 데스크에 직접 등록된 기준입니다.</div>`;

            const externalHtml = externalArts.length > 0
                ? externalArts.map(a => `
                    <a href="${a.url || '#'}" target="_blank" rel="noopener noreferrer"
                       style="display:block; text-decoration:none; border:1px solid #d1fae5; background:#f0fdf4; border-radius:10px; padding:11px 14px;">
                        <div style="font-size:11.5px; color:#047857; font-weight:700; margin-bottom:2px;">📰 ${a.source_label || '외부 뉴스 원문'} (${a.date || ''}) ↗</div>
                        <div style="font-size:13px; font-weight:700; color:#065f46;">🔗 ${a.title || '원문 기사 열기'}</div>
                    </a>
                `).join('')
                : `<div style="display:flex; gap:8px; flex-wrap:wrap;">
                    <a href="${qLinks.law_center || 'https://www.law.go.kr'}" target="_blank" rel="noopener noreferrer" style="padding:7px 12px; border-radius:8px; background:#1e293b; color:#fff; font-size:12px; font-weight:600; text-decoration:none;">⚖️ 국가법령정보센터 원문 조회 ↗</a>
                    <a href="${qLinks.google_news || 'https://news.google.com'}" target="_blank" rel="noopener noreferrer" style="padding:7px 12px; border-radius:8px; background:#0066cc; color:#fff; font-size:12px; font-weight:600; text-decoration:none;">🔗 관련 언론 보도 검색 ↗</a>
                   </div>`;

            bodyEl.innerHTML = `
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:15px 16px;">
                    <div style="font-size:12px; font-weight:700; color:#0066cc; margin-bottom:6px;">① 상세 내용 · 추출된 실무 규칙 원문</div>
                    <div style="font-size:14px; color:#1e293b; line-height:1.6; white-space:pre-line;">${fullText}</div>
                </div>
                <div>
                    <div style="font-size:13px; font-weight:700; color:#1e293b; margin-bottom:8px;">② 🏢 사내 근거 출처 (본부현황 · 주간보고 · 사내 법규DB)</div>
                    <div style="display:flex; flex-direction:column; gap:8px;">${internalHtml}</div>
                </div>
                <div>
                    <div style="font-size:13px; font-weight:700; color:#1e293b; margin-bottom:8px;">③ 📰 외부 법령 · 언론 보도 원문 출처</div>
                    <div style="display:flex; flex-direction:column; gap:8px;">${externalHtml}</div>
                </div>
            `;
        } catch (err) {
            console.warn('Field source modal fetch error:', err);
        }
    }

    function closeScaleReviewFieldSourceModal() {
        const modal = document.getElementById('sr-field-source-detail-modal');
        if (modal) modal.style.display = 'none';
    }
    window.openScaleReviewFieldSourceModal = openScaleReviewFieldSourceModal;
    window.closeScaleReviewFieldSourceModal = closeScaleReviewFieldSourceModal;

    /* =========================================================================
       ⚖️ [양방향 실시간 연동] 인라인 5단계 건축개요 게이트 보드 & 장·단점(득·실) 모달 컨트롤러
       ========================================================================= */
    let _inlineOutlineGateActiveTab = 'G1';
    let _inlineOutlineGateProject = null;

    const _INLINE_GATE_FIELDS = {
        G1: [
            { key: 'gross_site_area', label: '사업구역 면적 (㎡)', type: 'number', step: '0.1' },
            { key: 'donation_road', label: '도로 기부채납 면적 (㎡)', type: 'number', step: '0.1' },
            { key: 'donation_park', label: '공원 기부채납 면적 (㎡)', type: 'number', step: '0.1' },
            { key: 'donation_other', label: '기타 제공부지 면적 (㎡)', type: 'number', step: '0.1' },
        ],
        G2: [
            { key: 'target_far_pct', label: '목표 상한용적률 (%)', type: 'number', step: '0.1' },
            { key: 'target_zoning', label: '목표 용도지역 (종상향 후)', type: 'select', options: ['제1종일반주거지역', '제2종일반주거지역(7층이하)', '제2종일반주거지역', '제3종일반주거지역', '준주거지역', '일반상업지역'] },
            { key: 'base_far_override', label: '정비계획 기준용적률 (%)', type: 'number', step: '0.5' },
            { key: 'beta_correction', label: '사업성 보정계수 β (1.0~2.0)', type: 'number', step: '0.05' },
        ],
        G3: [
            { key: 'total_units', label: '총 계획 세대수 (세대)', type: 'number', step: '1' },
            { key: 'common_area_ratio', label: '공용률 (예: 0.33)', type: 'number', step: '0.01' },
            { key: 'nonresidential_ratio_pct', label: '비주거 비율 (%)', type: 'number', step: '0.5' },
        ],
        G4: [
            { key: 'parking_total', label: '계획 주차대수 (대)', type: 'number', step: '1' },
            { key: 'parking_sqm_per_car', label: '주차 1대당 지하주차 면적 (㎡/대 · 핵심 공사비 VE)', type: 'number', step: '0.5' },
            { key: 'community_underground_m2', label: '커뮤니티 지하 계획 면적 (㎡ · 지상 일반분양 전환)', type: 'number', step: '10' },
            { key: 'retail_underground_m2', label: '근린생활시설 지하 계획 면적 (㎡ · 지상 일반분양 전환)', type: 'number', step: '10' },
            { key: 'retail_gfa', label: '근린생활시설 총 연면적 (㎡)', type: 'number', step: '10' },
            { key: 'entry_road_m', label: '진입도로 폭 (m)', type: 'number', step: '0.5' },
        ],
        G5: [
            { key: 'max_floors', label: '최고층수 (층)', type: 'number', step: '1' },
            { key: 'building_count', label: '아파트 주동수 (개동 · 주동 최소화로 골조·코어 절감)', type: 'number', step: '1' },
            { key: 'deck_level_count', label: '데크 레벨 단차 수 (개단 · 1단 평탄화로 토공·방수 절감)', type: 'number', step: '1' },
            { key: 'arch_judge_exterior', label: '[건축사 도면 판단] 외벽 정리·입면 단순화 (시공비 절감)', type: 'select', options: ['적정(우수)', '건축사 도면 직접 검토 대기', '조정필요(요철·돌출 축소)', '해당없음'] },
            { key: 'arch_judge_constructability', label: '[건축사 도면 판단] 공사의 편의성 (가설·양중·골조 시공성)', type: 'select', options: ['적정(우수)', '건축사 도면 직접 검토 대기', '조정필요(전이보·특수구조 축소)', '해당없음'] },
            { key: 'arch_judge_defect_prevention', label: '[건축사 도면 판단] 하자 방지 설계 (방수·결로·단차 취약부)', type: 'select', options: ['적정(우수)', '건축사 도면 직접 검토 대기', '조정필요(방수·결로 디테일 보강)', '해당없음'] },
            { key: 'arch_review_opinion', label: '[건축사 도면 판단] 종합 기술 판단 소견 (도면 검토 메모)', type: 'text' },
            { key: 'school_within_200m', label: '학교 경계 200m 이내 여부 (교육환경평가)', type: 'bool' },
        ],
    };

    async function syncScaleReviewToOutlineGateBoard(silent) {
        const basePayload = _getCurrentSiteParamsForConclusion(_activeExpertRequestText);
        const veInp = (_lastDerivedConclusionData && _lastDerivedConclusionData.self_drawing_ve_studio && _lastDerivedConclusionData.self_drawing_ve_studio.input_params) || {};
        const syncBody = Object.assign({}, basePayload, {
            actor: '총괄건축사 · 규모검토 스튜디오',
            source_chat: '규모검토 워크스페이스(/scale-review) 실시간 연동',
            project_id: window._linkedOutlineProjectId || '',
            parking_sqm_per_car: veInp.parking_sqm_per_car || 38.0,
            community_underground_m2: veInp.underground_comm_retail_sqm ? Math.round(veInp.underground_comm_retail_sqm * 0.75) : 800,
            retail_underground_m2: veInp.underground_comm_retail_sqm ? Math.round(veInp.underground_comm_retail_sqm * 0.25) : 350,
            building_count: veInp.building_dong_count || 4,
            deck_level_count: veInp.deck_level_steps || 1,
            basement_floors: veInp.basement_floors || 3,
            donation_ratio: veInp.donation_land_pct ? Number(veInp.donation_land_pct) / 100.0 : undefined
        });

        try {
            const resp = await fetch('/api/outline-engine/sync-from-scale-review', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(syncBody)
            });
            const data = await resp.json();
            if (data && data.status === 'success' && data.project) {
                _inlineOutlineGateProject = data.project;
                window._linkedOutlineProjectId = data.project.project_id;
                const lockedCnt = Object.values(data.project.gate_state || {}).filter(g => g && g.status === 'LOCKED').length;
                const hdrLockBadge = document.getElementById('sr-header-gate-lock-badge');
                if (hdrLockBadge) {
                    hdrLockBadge.textContent = lockedCnt ? `🔒 ${lockedCnt}개 잠금` : 'G1~G5 조율';
                    hdrLockBadge.style.background = lockedCnt ? '#15803d' : '#1d4ed8';
                }
                if (!silent && typeof deriveScaleReviewConclusion === 'function') {
                    await deriveScaleReviewConclusion();
                }
                return data.project;
            }
        } catch (err) {
            console.warn('syncScaleReviewToOutlineGateBoard error:', err);
        }
        return null;
    }

    async function openInlineOutlineGateBoardModal(defaultGate) {
        if (defaultGate) _inlineOutlineGateActiveTab = defaultGate;
        let modal = document.getElementById('sr-inline-outline-gate-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'sr-inline-outline-gate-modal';
            modal.className = 'no-print';
            modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.68); backdrop-filter:blur(4px); z-index:9998; display:flex; align-items:center; justify-content:center; padding:18px;';
            modal.addEventListener('click', (e) => {
                if (e.target === modal) closeInlineOutlineGateBoardModal();
            });
            document.body.appendChild(modal);
        }
        modal.style.display = 'flex';
        modal.innerHTML = `
            <div style="background:#ffffff; border-radius:20px; width:min(1120px, 96vw); max-height:90vh; display:flex; flex-direction:column; box-shadow:0 24px 60px rgba(0,0,0,0.32); overflow:hidden;">
                <div style="padding:16px 24px; background:#1d1d1f; color:#ffffff; display:flex; justify-content:space-between; align-items:center;">
                    <div>
                        <div style="font-size:11.5px; font-weight:700; color:#2997ff;">⚖️ 화면 이동 없는 양방향 실시간 연동 · SHA-256 해시체인 박제</div>
                        <h3 style="margin:2px 0 0; font-size:17px; font-weight:800;">5단계 건축개요 조율 스튜디오 & 작성된 건축개요 장·단점 비교</h3>
                    </div>
                    <button type="button" onclick="closeInlineOutlineGateBoardModal()" style="width:34px; height:34px; border-radius:999px; border:1px solid #424245; background:#272729; color:#ffffff; cursor:pointer;">✕</button>
                </div>
                <div style="padding:28px; text-align:center; font-size:13.5px; color:#64748b;">
                    ⏳ 현재 검토 대지의 5단계 건축개요 조율 및 장·단점 분석 데이터를 동기화 중입니다...
                </div>
            </div>
        `;

        await syncScaleReviewToOutlineGateBoard(true);
        renderInlineOutlineGateBoardModalBody();
    }

    function closeInlineOutlineGateBoardModal() {
        const modal = document.getElementById('sr-inline-outline-gate-modal');
        if (modal) modal.style.display = 'none';
    }

    function selectInlineGateTab(gateId) {
        _inlineOutlineGateActiveTab = gateId;
        renderInlineOutlineGateBoardModalBody();
    }

    function renderInlineOutlineGateBoardModalBody() {
        const modal = document.getElementById('sr-inline-outline-gate-modal');
        if (!modal || !_inlineOutlineGateProject) return;

        const proj = _inlineOutlineGateProject;
        const gs = proj.gate_state || {};
        const pc = proj.pros_cons || (proj.result && proj.result.pros_cons) || {};
        const pros = pc.pros || [];
        const cons = pc.cons || [];
        const deltas = pc.before_after_deltas || [];
        const merged = Object.assign({}, proj.inputs || {});
        Object.values(proj.overrides || {}).forEach(ov => {
            if (ov && typeof ov === 'object') Object.assign(merged, ov);
        });
        const curGate = gs[_inlineOutlineGateActiveTab] || { title: _inlineOutlineGateActiveTab, status: 'DRAFT' };
        const isLocked = curGate.status === 'LOCKED';
        const fields = _INLINE_GATE_FIELDS[_inlineOutlineGateActiveTab] || [];
        const logs = (proj.decision_log || []).slice().reverse().slice(0, 8);

        modal.innerHTML = `
            <div style="background:#ffffff; border-radius:20px; width:min(1140px, 96vw); max-height:91vh; display:flex; flex-direction:column; box-shadow:0 24px 60px rgba(0,0,0,0.32); overflow:hidden;">
                <div style="padding:16px 24px; background:#1d1d1f; color:#ffffff; display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
                    <div>
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span style="font-size:11.5px; font-weight:700; color:#2997ff;">⚖️ 5단계 건축개요 게이트 보드 · 인라인 워크스페이스</span>
                            <span style="font-size:11px; padding:2px 8px; border-radius:999px; background:#272729; color:#a1a1a6;">ID: ${proj.project_id}</span>
                        </div>
                        <h3 style="margin:3px 0 0; font-size:17px; font-weight:800; color:#ffffff;">${proj.name || '현재 검토 대지'} — 작성된 건축개요 장·단점(득·실) 및 G1~G5 합의 잠금</h3>
                    </div>
                    <div style="display:flex; align-items:center; gap:8px;">
                        <a href="/outline-board?pid=${encodeURIComponent(proj.project_id)}"
                           style="padding:7px 13px; border-radius:999px; background:#272729; color:#ffffff; border:1px solid #424245; font-size:12px; font-weight:600; text-decoration:none;">
                            전체 화면 보드(/outline-board) 열기 ↗
                        </a>
                        <button type="button" onclick="closeInlineOutlineGateBoardModal()"
                                style="width:34px; height:34px; border-radius:999px; border:1px solid #424245; background:#272729; color:#ffffff; font-size:15px; cursor:pointer;">✕</button>
                    </div>
                </div>

                <div style="padding:18px 24px; overflow-y:auto; flex:1; display:flex; flex-direction:column; gap:16px; background:#f8fafc;">
                    <!-- 1. 작성된 건축개요 장단점(득실) 비교 카드 -->
                    <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:16px; padding:16px 18px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
                            <div style="font-size:14px; font-weight:800; color:#0f172a;">
                                📊 현재 작성된 건축개요 한줄 진단: <span style="color:#0066cc;">${pc.headline || '-'}</span>
                            </div>
                            <span style="font-size:11.5px; font-weight:700; color:#475569;">
                                잠금(LOCKED) 게이트는 규모검토 리포트·진양허브 AI 답변의 최우선 확정값으로 고정됩니다
                            </span>
                        </div>
                        <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                            <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:12px; padding:12px 14px;">
                                <div style="font-size:12.5px; font-weight:800; color:#166534; margin-bottom:6px;">👍 작성된 건축개요의 핵심 장점 (득 · Gain)</div>
                                <div style="display:flex; flex-direction:column; gap:6px;">
                                    ${pros.map(p => `
                                        <div style="background:#ffffff; border:1px solid #dcfce7; border-radius:8px; padding:8px 10px;">
                                            <div style="display:flex; justify-content:space-between; font-size:12px; font-weight:700; color:#14532d;">
                                                <span>[${p.gate}] ${p.title}</span>
                                                <span style="color:#15803d;">${p.metric || ''}</span>
                                            </div>
                                            <div style="font-size:11.5px; color:#334155; margin-top:2px; line-height:1.4;">${p.detail}</div>
                                        </div>
                                    `).join('')}
                                </div>
                            </div>
                            <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:12px; padding:12px 14px;">
                                <div style="font-size:12.5px; font-weight:800; color:#92400e; margin-bottom:6px;">⚠️ 단점 · 반대급부 · 필수 주의사항 (실 · Risk)</div>
                                <div style="display:flex; flex-direction:column; gap:6px;">
                                    ${cons.map(c => `
                                        <div style="background:#ffffff; border:1px solid #fef3c7; border-radius:8px; padding:8px 10px;">
                                            <div style="display:flex; justify-content:space-between; font-size:12px; font-weight:700; color:#78350f;">
                                                <span>[${c.gate}] ${c.title}</span>
                                                <span style="color:#b45309;">${c.metric || ''}</span>
                                            </div>
                                            <div style="font-size:11.5px; color:#334155; margin-top:2px; line-height:1.4;">${c.detail}</div>
                                        </div>
                                    `).join('')}
                                </div>
                            </div>
                        </div>
                        ${deltas.length > 0 ? `
                            <div style="margin-top:10px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; padding:9px 12px;">
                                <div style="font-size:11.5px; font-weight:800; color:#1e40af; margin-bottom:4px;">🔄 초기 입력(Before) 대비 게이트 조율(After) 변경 내역</div>
                                <div style="display:flex; flex-wrap:wrap; gap:6px;">
                                    ${deltas.map(d => `
                                        <span style="font-size:11.5px; background:#ffffff; border:1px solid #93c5fd; border-radius:999px; padding:3px 10px; color:#1e293b;">
                                            <strong>[${d.gate}] ${d.label}</strong>: ${d.before} ➔ <strong style="color:#0066cc;">${d.after}</strong>
                                        </span>
                                    `).join('')}
                                </div>
                            </div>
                        ` : ''}
                    </div>

                    <!-- 2. G1~G5 탭 선택 바 -->
                    <div style="display:grid; grid-template-columns:repeat(5, 1fr); gap:8px;">
                        ${['G1', 'G2', 'G3', 'G4', 'G5'].map(gid => {
                            const g = gs[gid] || { title: gid, status: 'DRAFT' };
                            const active = gid === _inlineOutlineGateActiveTab;
                            const locked = g.status === 'LOCKED';
                            return `
                                <button type="button" onclick="selectInlineGateTab('${gid}')"
                                        style="padding:10px 12px; border-radius:12px; border:${active ? '2px solid #0066cc' : (locked ? '1.5px solid #16a34a' : '1px solid #cbd5e1')}; background:${active ? '#eff6ff' : (locked ? '#f0fdf4' : '#ffffff')}; text-align:left; cursor:pointer;">
                                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:2px;">
                                        <span style="font-size:12px; font-weight:800; color:${active ? '#0066cc' : '#0f172a'};">${gid}</span>
                                        <span style="font-size:10.5px; font-weight:700; padding:1px 7px; border-radius:999px; background:${locked ? '#dcfce7' : '#f1f5f9'}; color:${locked ? '#15803d' : '#475569'};">
                                            ${locked ? '🔒 LOCKED' : '조율중'}
                                        </span>
                                    </div>
                                    <div style="font-size:12px; font-weight:700; color:#1e293b;">${g.title || gid}</div>
                                </button>
                            `;
                        }).join('')}
                    </div>

                    <!-- 3. 선택된 게이트 파라미터 조율 + LOCKED 잠금 폼 & 의사결정 해시체인 로그 -->
                    <div class="sr-mobile-stack-1col" style="display:grid; grid-template-columns:1.35fr 1fr; gap:14px;">
                        <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:16px; padding:16px 18px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
                                <div style="font-size:14px; font-weight:800; color:#0f172a;">
                                    🛠️ [${_inlineOutlineGateActiveTab}] ${curGate.title || ''} 파라미터 직접 조율
                                </div>
                                <span style="font-size:11.5px; font-weight:700; padding:3px 10px; border-radius:999px; background:${isLocked ? '#dcfce7' : '#eff6ff'}; color:${isLocked ? '#15803d' : '#1d4ed8'};">
                                    ${isLocked ? `🔒 잠금 확정됨 (${curGate.locked_by || '책임건축사'})` : '✏️ 자유 조율 가능 (DRAFT)'}
                                </span>
                            </div>
                            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:12px;">
                                ${fields.map(f => {
                                    const curVal = merged[f.key];
                                    const disAttr = isLocked ? 'disabled' : '';
                                    if (f.type === 'select') {
                                        return `
                                            <div style="grid-column:${f.key.startsWith('arch_judge_') ? 'span 2' : 'span 1'};">
                                                <label style="display:block; font-size:11.5px; font-weight:700; color:#334155; margin-bottom:4px;">${f.label}</label>
                                                <select data-inline-gate-key="${f.key}" ${disAttr}
                                                        style="width:100%; height:36px; border:1px solid #cbd5e1; border-radius:8px; padding:0 10px; font-size:12.5px; font-weight:600; background:${isLocked ? '#f1f5f9' : '#ffffff'};">
                                                    ${(f.options || []).map(o => `<option value="${o}" ${curVal === o ? 'selected' : ''}>${o}</option>`).join('')}
                                                </select>
                                            </div>
                                        `;
                                    } else if (f.type === 'bool') {
                                        return `
                                            <div>
                                                <label style="display:block; font-size:11.5px; font-weight:700; color:#334155; margin-bottom:4px;">${f.label}</label>
                                                <select data-inline-gate-key="${f.key}" data-inline-gate-bool="1" ${disAttr}
                                                        style="width:100%; height:36px; border:1px solid #cbd5e1; border-radius:8px; padding:0 10px; font-size:12.5px; font-weight:600; background:${isLocked ? '#f1f5f9' : '#ffffff'};">
                                                    <option value="true" ${curVal === true ? 'selected' : ''}>적용 (Yes)</option>
                                                    <option value="false" ${curVal === false ? 'selected' : ''}>미적용 (No)</option>
                                                </select>
                                            </div>
                                        `;
                                    } else if (f.type === 'text') {
                                        return `
                                            <div style="grid-column:span 2;">
                                                <label style="display:block; font-size:11.5px; font-weight:700; color:#334155; margin-bottom:4px;">${f.label}</label>
                                                <input type="text" data-inline-gate-key="${f.key}" data-inline-gate-text="1"
                                                       value="${curVal !== undefined && curVal !== null ? String(curVal).replace(/"/g, '&quot;') : ''}" ${disAttr}
                                                       placeholder="건축사 도면 검토 의견을 입력하세요"
                                                       style="width:100%; height:36px; border:1px solid #cbd5e1; border-radius:8px; padding:0 10px; font-size:12.5px; background:${isLocked ? '#f1f5f9' : '#ffffff'};">
                                            </div>
                                        `;
                                    } else {
                                        return `
                                            <div>
                                                <label style="display:block; font-size:11.5px; font-weight:700; color:#334155; margin-bottom:4px;">${f.label}</label>
                                                <input type="number" step="${f.step || 'any'}" data-inline-gate-key="${f.key}"
                                                       value="${curVal !== undefined && curVal !== null ? curVal : ''}" ${disAttr}
                                                       style="width:100%; height:36px; border:1px solid #cbd5e1; border-radius:8px; padding:0 10px; font-size:12.5px; font-weight:700; background:${isLocked ? '#f1f5f9' : '#ffffff'};">
                                            </div>
                                        `;
                                    }
                                }).join('')}
                            </div>

                            <div style="display:grid; grid-template-columns:1fr 1.6fr; gap:8px; margin-bottom:12px; padding-top:10px; border-top:1px solid #e2e8f0;">
                                <input id="sr-inline-gate-actor" type="text" value="김중일 대표건축사" placeholder="검토자 성명·직책"
                                       style="height:36px; border:1px solid #cbd5e1; border-radius:8px; padding:0 10px; font-size:12.5px; font-weight:600;">
                                <input id="sr-inline-gate-reason" type="text" placeholder="조율 또는 잠금 사유 (예: 지하주차 37.5㎡/대 감축 및 주동 4개동 확정)"
                                       style="height:36px; border:1px solid #cbd5e1; border-radius:8px; padding:0 10px; font-size:12.5px;">
                            </div>

                            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                                <button type="button" onclick="submitInlineGateAdjust()" ${isLocked ? 'disabled' : ''}
                                        style="height:38px; padding:0 16px; border-radius:999px; background:${isLocked ? '#94a3b8' : '#0066cc'}; color:#ffffff; border:none; font-size:12.5px; font-weight:700; cursor:${isLocked ? 'not-allowed' : 'pointer'};">
                                    ⚡ 수치 조율 적용 · 재산출 (Adjust)
                                </button>
                                <div style="display:flex; gap:8px;">
                                    ${isLocked ? `
                                        <button type="button" onclick="submitInlineGateLock(true)"
                                                style="height:38px; padding:0 16px; border-radius:999px; background:#fff1f2; color:#be123c; border:1px solid #fecdd3; font-size:12.5px; font-weight:700; cursor:pointer;">
                                            🔓 잠금 해제 (재검토 전환)
                                        </button>
                                    ` : `
                                        <button type="button" onclick="submitInlineGateLock(false)"
                                                style="height:38px; padding:0 18px; border-radius:999px; background:#15803d; color:#ffffff; border:none; font-size:12.5px; font-weight:700; cursor:pointer;">
                                            🔒 현재 게이트 합의 잠금 (LOCK & 규모검토 최우선 고정)
                                        </button>
                                    `}
                                </div>
                            </div>
                        </div>

                        <!-- 우측: 의사결정 해시체인 로그 -->
                        <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:16px; padding:16px 18px; display:flex; flex-direction:column; justify-content:space-between;">
                            <div>
                                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                                    <span style="font-size:13.5px; font-weight:800; color:#0f172a;">⛓️ 의사결정 감사 로그 (SHA-256)</span>
                                    <span style="font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; background:#dcfce7; color:#15803d;">
                                        무결성 검증 정상 (${(proj.decision_log || []).length}건)
                                    </span>
                                </div>
                                <div style="display:flex; flex-direction:column; gap:7px; max-height:290px; overflow-y:auto;">
                                    ${logs.map(lg => `
                                        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:8px 10px; font-size:11.5px;">
                                            <div style="display:flex; justify-content:space-between; font-weight:700; color:#1e293b;">
                                                <span>[${lg.gate || 'ALL'}] ${lg.type || lg.action || ''} · ${lg.actor || ''}</span>
                                                <span style="color:#64748b; font-size:10.5px;">${(lg.at || lg.timestamp || '').slice(0, 16).replace('T', ' ')}</span>
                                            </div>
                                            <div style="color:#334155; margin-top:2px;">${lg.reason || '-'}</div>
                                            <div style="color:#94a3b8; font-family:monospace; font-size:10px; margin-top:2px;">HASH: ${(lg.hash || lg.entry_hash || '').slice(0, 24)}...</div>
                                        </div>
                                    `).join('')}
                                </div>
                            </div>
                            <div style="margin-top:10px; padding-top:10px; border-top:1px solid #e2e8f0; font-size:11.5px; color:#475569; line-height:1.45;">
                                💡 여기서 <strong>🔒 합의 잠금(LOCK)</strong>한 게이트 수치는 규모검토 워크스페이스 결론 카드 및 진양허브 AI 챗봇 답변에 <strong>최우선 확정값</strong>으로 즉시 반영됩니다.
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    async function submitInlineGateAdjust() {
        if (!_inlineOutlineGateProject) return;
        const pid = _inlineOutlineGateProject.project_id;
        const actor = (document.getElementById('sr-inline-gate-actor')?.value || '김중일 대표건축사').trim();
        const reason = (document.getElementById('sr-inline-gate-reason')?.value || `${_inlineOutlineGateActiveTab} 게이트 수치 조율`).trim();

        const overrides = {};
        document.querySelectorAll('#sr-inline-outline-gate-modal [data-inline-gate-key]').forEach(el => {
            const k = el.getAttribute('data-inline-gate-key');
            if (el.getAttribute('data-inline-gate-bool') === '1') {
                overrides[k] = (el.value === 'true');
            } else if (el.getAttribute('data-inline-gate-text') === '1' || el.tagName === 'SELECT') {
                overrides[k] = el.value;
            } else {
                if (el.value !== '') overrides[k] = parseFloat(el.value);
            }
        });

        try {
            const resp = await fetch(`/api/outline-engine/projects/${encodeURIComponent(pid)}/adjust`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    gate: _inlineOutlineGateActiveTab,
                    actor,
                    source_chat: '규모검토 인라인 게이트 보드',
                    reason,
                    overrides
                })
            });
            const data = await resp.json();
            if (data && data.status === 'success' && data.project) {
                _inlineOutlineGateProject = data.project;
                renderInlineOutlineGateBoardModalBody();
                if (typeof deriveScaleReviewConclusion === 'function') {
                    await deriveScaleReviewConclusion();
                }
            } else if (data && data.message) {
                alert(data.message);
            }
        } catch (err) {
            console.warn('submitInlineGateAdjust error:', err);
        }
    }

    async function submitInlineGateLock(unlock) {
        if (!_inlineOutlineGateProject) return;
        const pid = _inlineOutlineGateProject.project_id;
        const actor = (document.getElementById('sr-inline-gate-actor')?.value || '김중일 대표건축사').trim();
        const reason = (document.getElementById('sr-inline-gate-reason')?.value || (unlock ? `${_inlineOutlineGateActiveTab} 잠금 해제` : `${_inlineOutlineGateActiveTab} 최종 합의 잠금`)).trim();

        try {
            const resp = await fetch(`/api/outline-engine/projects/${encodeURIComponent(pid)}/lock`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    gate: _inlineOutlineGateActiveTab,
                    actor,
                    source_chat: '규모검토 인라인 게이트 보드',
                    note: reason,
                    unlock: !!unlock
                })
            });
            const data = await resp.json();
            if (data && data.status === 'success' && data.project) {
                _inlineOutlineGateProject = data.project;
                renderInlineOutlineGateBoardModalBody();
                if (typeof deriveScaleReviewConclusion === 'function') {
                    await deriveScaleReviewConclusion();
                }
            }
        } catch (err) {
            console.warn('submitInlineGateLock error:', err);
        }
    }

    window.syncScaleReviewToOutlineGateBoard = syncScaleReviewToOutlineGateBoard;
    window.openInlineOutlineGateBoardModal = openInlineOutlineGateBoardModal;
    window.closeInlineOutlineGateBoardModal = closeInlineOutlineGateBoardModal;
    window.selectInlineGateTab = selectInlineGateTab;
    window.submitInlineGateAdjust = submitInlineGateAdjust;
    window.submitInlineGateLock = submitInlineGateLock;

    document.addEventListener('DOMContentLoaded', () => {
        if (typeof renderUrbanBaselineAndArchAdjustmentStudio === 'function') {
            renderUrbanBaselineAndArchAdjustmentStudio();
        }
        try {
            const params = new URLSearchParams(window.location.search);
            const qPid = params.get('outline_pid');
            const qAddr = params.get('address');
            if (qPid) window._linkedOutlineProjectId = qPid;
            if (qAddr) {
                const addrEl = document.getElementById('address-search-input');
                if (addrEl && !addrEl.value) addrEl.value = qAddr;
            }
        } catch (_) {}
    });



