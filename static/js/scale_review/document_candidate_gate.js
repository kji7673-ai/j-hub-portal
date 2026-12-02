/* ============================================================================
 * Phase 2 + Multimodal Scanned-PDF Shared Module: document_candidate_gate.js
 * Byte-identical across j-hub-portal & j-hub-b2b-edition (SHA-256 parity).
 * 1) Renders project meta, upper-plan guidelines, land-use & block variants
 *    (총괄 1st priority default + 4-2 BL / 4-3 BL selectable blocks)
 * 2) Connects confirmed candidate to 3-tier Map Boundary Linkage + Overlay Studio
 * 3) Preserves PDF original baseline (1안) + 1-click Alternative comparison (2안)
 * ========================================================================== */
(function () {
    'use strict';
    if (window.__jhDocCandidateGateLoaded) return;
    window.__jhDocCandidateGateLoaded = true;

    window._jhBoundaryConfirmationState = 'CONFIRMED_BOUNDARY';
    window._jhDocDissectionHistory = window._jhDocDissectionHistory || [];

    function _esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function _fmtSqm(v) {
        if (v == null || isNaN(Number(v)) || Number(v) <= 0) return '-';
        return Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 }) + '㎡';
    }

    function _injectStyles() {
        if (document.getElementById('jh-doc-gate-styles')) return;
        const st = document.createElement('style');
        st.id = 'jh-doc-gate-styles';
        st.textContent = [
            '#jh-partial-proceed-banner{display:none;margin:10px 0;padding:12px 16px;border-radius:14px;background:#fffbeb;border:1.5px solid #f59e0b;color:#78350f;font-size:13px;font-weight:600;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;}',
            '#jh-partial-proceed-banner.is-active{display:flex;}',
            '.jh-calc-held{position:relative;opacity:0.55;pointer-events:none;filter:grayscale(0.35);}',
            '.jh-calc-held-badge{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;background:#fef3c7;border:1px solid #f59e0b;color:#92400e;font-size:11.5px;font-weight:800;margin-left:8px;}',
            'dialog#jh-doc-candidate-gate-modal{border:none;border-radius:20px;padding:0;max-width:780px;width:min(95vw,780px);max-height:90vh;overflow-y:auto;box-shadow:0 24px 60px rgba(0,0,0,0.22);background:#ffffff;color:#1d1d1f;}',
            'dialog#jh-doc-candidate-gate-modal::backdrop{background:rgba(29,29,31,0.48);backdrop-filter:blur(4px);}',
            '.jh-cand-card{border:1px solid #d2d2d7;border-radius:14px;padding:12px 14px;background:#f5f5f7;margin-bottom:10px;cursor:pointer;transition:border-color .15s ease,background .15s ease;}',
            '.jh-cand-card.is-picked{border-color:#0066cc;background:#eff6ff;box-shadow:0 0 0 1px #0066cc;}'
        ].join('\n');
        document.head.appendChild(st);
    }

    function _ensurePartialBanner() {
        _injectStyles();
        let b = document.getElementById('jh-partial-proceed-banner');
        if (b) return b;
        b = document.createElement('div');
        b.id = 'jh-partial-proceed-banner';
        b.className = 'no-print';
        b.innerHTML =
            '<div><strong>구역계 미확정(부분 진행 중)</strong> · 용적률·세대수·비례율·분담금 산정만 보류됩니다. 자료 해체 정리·법규 질의·사전 개요 검토는 계속할 수 있습니다.</div>' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                '<button type="button" onclick="window.jhReopenLastCandidateGate()" style="height:30px;padding:0 12px;border-radius:999px;border:1px solid #d97706;background:#ffffff;color:#92400e;font-size:12px;font-weight:700;cursor:pointer;">후보 다시 선택</button>' +
                '<button type="button" onclick="document.getElementById(\'jh-mindmap-bottom-file-input\')?.click()" style="height:30px;padding:0 12px;border-radius:999px;border:none;background:#0066cc;color:#ffffff;font-size:12px;font-weight:700;cursor:pointer;">자료 추가</button>' +
            '</div>';
        const host = document.getElementById('jy-brief-collapsible-body') || document.getElementById('jh-scale-studio') || document.body;
        if (host && host.firstChild) host.insertBefore(b, host.firstChild);
        else document.body.prepend(b);
        return b;
    }

    window.jhSetBoundaryConfirmationState = function (state, meta) {
        const st = (state === 'UNCONFIRMED_BOUNDARY') ? 'UNCONFIRMED_BOUNDARY' : 'CONFIRMED_BOUNDARY';
        window._jhBoundaryConfirmationState = st;
        const banner = _ensurePartialBanner();
        const heldCards = ['jh-exec-card-step3', 'jh-exec-card-step4', 'jh-exec-card-step5'];
        if (st === 'UNCONFIRMED_BOUNDARY') {
            banner.classList.add('is-active');
            heldCards.forEach(function (cid) {
                const el = document.getElementById(cid);
                if (!el) return;
                el.classList.add('jh-calc-held');
                const h3 = el.querySelector('h3');
                if (h3 && !h3.querySelector('.jh-calc-held-badge')) {
                    const tag = document.createElement('span');
                    tag.className = 'jh-calc-held-badge';
                    tag.textContent = '구역계 확정 후 자동 산출';
                    h3.appendChild(tag);
                }
            });
        } else {
            banner.classList.remove('is-active');
            heldCards.forEach(function (cid) {
                const el = document.getElementById(cid);
                if (!el) return;
                el.classList.remove('jh-calc-held');
                el.querySelectorAll('.jh-calc-held-badge').forEach(function (x) { x.remove(); });
            });
            if (meta && meta.file_name) {
                const msg = '[확정 반영] ' + _esc(meta.file_name) + (meta.label ? (' · ' + _esc(meta.label)) : '') + (meta.page_no ? (' (' + meta.page_no + '쪽)') : '') + ' 기준으로 구역계·건축개요를 확정했습니다.';
                if (typeof window._setBottomAiReplyBanner === 'function') window._setBottomAiReplyBanner(msg);
            }
        }
    };

    function _ensureModal() {
        _injectStyles();
        let dlg = document.getElementById('jh-doc-candidate-gate-modal');
        if (dlg) return dlg;
        dlg = document.createElement('dialog');
        dlg.id = 'jh-doc-candidate-gate-modal';
        dlg.setAttribute('closedby', 'any');
        document.body.appendChild(dlg);
        return dlg;
    }

    async function _commitCandidateAction(action, payload, chosenCandidate, parseResult) {
        const body = Object.assign({ action: action }, payload || {});
        let d = null;
        try {
            const resp = await fetch('/api/scale-review/confirm-doc-candidate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
            d = await resp.json();
        } catch (_e) {
            d = { success: true, confirmation_state: action === 'defer_partial' ? 'UNCONFIRMED_BOUNDARY' : 'CONFIRMED_BOUNDARY', applied_params: payload };
        }
        const state = (d && d.confirmation_state) || (action === 'defer_partial' ? 'UNCONFIRMED_BOUNDARY' : 'CONFIRMED_BOUNDARY');
        window.jhSetBoundaryConfirmationState(state, body);
        const dlg = document.getElementById('jh-doc-candidate-gate-modal');
        if (dlg && dlg.open) dlg.close();

        if (state === 'CONFIRMED_BOUNDARY' && chosenCandidate) {
            // 1) 지도 3단계 구역계 + 도면 반투명 오버레이 연동
            let linkage = parseResult && parseResult.map_linkage ? parseResult.map_linkage : null;
            if (chosenCandidate && !chosenCandidate.is_summary && parseResult) {
                try {
                    const lr = await fetch('/api/scale-review/resolve-doc-map-boundary', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            project_meta: chosenCandidate.project_meta || parseResult.project_meta,
                            variant: chosenCandidate,
                            map_overlays: parseResult.map_overlays || []
                        })
                    });
                    const ld = await lr.json();
                    if (ld && ld.success && ld.map_linkage) linkage = ld.map_linkage;
                } catch (_le) {}
            }
            if (linkage && typeof window.jhApplyDocMapLinkage === 'function') {
                await window.jhApplyDocMapLinkage(linkage, chosenCandidate);
            }
            // 2) PDF 원안 1안 보존 및 비교 기준 적용
            if (typeof window.jhApplyOriginalDocBaseline === 'function') {
                await window.jhApplyOriginalDocBaseline(chosenCandidate, parseResult || {}, d || {});
            } else if (d && d.applied_params && typeof window.refreshMindmapIntegratedWorkflow === 'function') {
                await window.refreshMindmapIntegratedWorkflow(d.applied_params);
            }
        } else if (state === 'CONFIRMED_BOUNDARY' && d && d.applied_params && typeof window.refreshMindmapIntegratedWorkflow === 'function') {
            await window.refreshMindmapIntegratedWorkflow(d.applied_params);
        }

        if (typeof window._mmAppendChat === 'function') {
            window._mmAppendChat({
                role: 'ai',
                html: state === 'CONFIRMED_BOUNDARY'
                    ? '<strong style="color:#15803d;">[자료 확정 완료 · 원안 1안 보존]</strong> ' + _esc(body.file_name || '선택 자료') + ' (' + _esc(body.label || '선택 안') + ' · ' + _esc(body.page_no || 1) + '쪽)을 지도와 기준 원안(1안)에 반영했습니다. 지도 위 도면 투명도/모서리를 조정하거나 [2안 대안 비교]를 생성할 수 있습니다.'
                    : '<strong style="color:#b45309;">[부분 진행 보류]</strong> 구역계가 미확정 상태이므로 용적률·세대수·비례율 산정만 보류하고, 자료 정리 및 일반·법규 질의는 계속 진행합니다.'
            });
        }
    }

    window.jhReopenLastCandidateGate = function () {
        if (window._jhLastDocCandidatePayload) {
            window.jhOpenDocCandidateGate(window._jhLastDocCandidatePayload);
        } else {
            document.getElementById('jh-mindmap-bottom-file-input')?.click();
        }
    };

    window.jhOpenDocCandidateGate = function (parseResult) {
        if (!parseResult) return;
        window._jhLastDocCandidatePayload = parseResult;
        const summary = parseResult.doc_dissection_summary || {};
        const meta = parseResult.project_meta || {};
        const upGuide = parseResult.upper_plan_guidelines || {};
        const linkage = parseResult.map_linkage || {};
        const bnds = Array.isArray(parseResult.boundary_candidates) ? parseResult.boundary_candidates : [];
        const outs = Array.isArray(parseResult.outline_candidates) ? parseResult.outline_candidates : [];
        window._jhDocDissectionHistory.push({
            file_name: summary.file_name || parseResult.filename || '업로드_문서',
            total_pages: summary.total_pages || 1,
            boundary_count: bnds.length,
            outline_count: outs.length
        });

        const dlg = _ensureModal();
        let selectedIdx = 0;

        const metaBanner = (meta.project_name || meta.address || upGuide.plan_name)
            ? '<div style="padding:10px 14px;border-radius:12px;background:#f8fafc;border:1px solid #cbd5e1;margin-bottom:10px;font-size:12.5px;line-height:1.55;">' +
                (meta.project_name ? '<div><strong style="color:#0f172a;">사업명:</strong> ' + _esc(meta.project_name) + (meta.author_firm ? (' (' + _esc(meta.author_firm) + ')') : '') + '</div>' : '') +
                (meta.address ? '<div><strong style="color:#0f172a;">대지위치:</strong> ' + _esc(meta.address) + (meta.zone_name ? (' · ' + _esc(meta.zone_name)) : '') + '</div>' : '') +
                (upGuide.plan_name ? '<div><strong style="color:#0f172a;">상위계획:</strong> ' + _esc(upGuide.plan_name) + (upGuide.zoning_after ? (' · ' + _esc(upGuide.zoning_before || '') + ' → ' + _esc(upGuide.zoning_after)) : '') + (upGuide.far_upper_pct ? (' · 상한용적률 ' + _esc(upGuide.far_upper_pct) + '%') : '') + '</div>' : '') +
                (linkage.source_label ? '<div style="margin-top:3px;color:#0066cc;font-weight:700;">🗺️ 지도 연동 준비: ' + _esc(linkage.source_label) + (Array.isArray(linkage.map_overlays) && linkage.map_overlays.length ? (' · 도면 오버레이 ' + linkage.map_overlays.length + '장 포함') : '') + '</div>' : '') +
              '</div>'
            : '';

        const allBndHtml = bnds.length
            ? bnds.map(function (c, idx) {
                const ol = c.outline || {};
                const lu = c.land_use || {};
                const um = Array.isArray(c.unit_mix) ? c.unit_mix : [];
                const mixChips = um.slice(0, 6).map(function (m) {
                    return '<span style="display:inline-block;padding:2px 7px;border-radius:999px;background:#fff;border:1px solid #d2d2d7;font-size:11px;margin-right:4px;margin-top:4px;">' + _esc(m.type_label) + ' ' + _esc(m.units) + '세대' + (m.is_rental ? '(임대)' : '') + '</span>';
                }).join('');
                const olLine = [
                    ol.far_pct ? ('용적률 ' + ol.far_pct + '%') : '',
                    ol.bcr_pct ? ('건폐율 ' + ol.bcr_pct + '%') : '',
                    ol.total_units ? ('총 ' + Number(ol.total_units).toLocaleString() + '세대' + (ol.rental_units ? '(임대 ' + ol.rental_units + ')' : '')) : '',
                    ol.max_floors ? ('지상 ' + ol.max_floors + '층' + (ol.basement_floors ? '/지하 ' + ol.basement_floors + '층' : '')) : '',
                    ol.parking_planned ? ('주차 ' + Number(ol.parking_planned).toLocaleString() + '대') : ''
                ].filter(Boolean).join(' · ');
                return '<div class="jh-cand-card' + (idx === 0 ? ' is-picked' : '') + '" data-bnd-idx="' + idx + '">' +
                    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">' +
                        '<strong style="font-size:13.5px;color:#1d1d1f;">' + _esc(c.region_label || c.label || '구역계 후보') + ' <span style="font-weight:500;color:#64748b;">(' + _esc(c.file_name) + ' · ' + _esc(c.page_no) + '쪽)</span></strong>' +
                        '<span style="font-size:11.5px;font-weight:800;color:#0066cc;">' + (c.area_sqm ? _fmtSqm(c.area_sqm) : ('신뢰도 ' + Math.round(Number(c.confidence || 0.5) * 100) + '%')) + '</span>' +
                    '</div>' +
                    '<div style="font-size:12px;color:#334155;"><b>토지이용:</b> ' + _esc(c.snippet || '-') + '</div>' +
                    (olLine ? '<div style="font-size:12px;color:#0f172a;margin-top:3px;"><b>건축개요:</b> ' + _esc(olLine) + (lu.apartment_site_area_sqm ? (' · 공동주택 대지 ' + _fmtSqm(lu.apartment_site_area_sqm)) : '') + '</div>' : '') +
                    (mixChips ? '<div style="margin-top:2px;">' + mixChips + '</div>' : '') +
                '</div>';
            }).join('')
            : '<div style="padding:12px;border-radius:12px;background:#fef2f2;border:1px solid #fecaca;color:#991b1b;font-size:13px;margin-bottom:10px;">문서에서 명확한 구역계·대지면적 후보를 찾지 못했습니다. 다른 자료를 선택하거나 자료를 추가해 주세요.</div>';

        dlg.innerHTML =
            '<div style="padding:22px 24px;">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px;">' +
                    '<span style="font-size:11.5px;font-weight:800;color:#0066cc;background:#eff6ff;padding:3px 10px;border-radius:999px;">자료 정밀 해체 · 확정 확인 게이트</span>' +
                    '<button type="button" onclick="document.getElementById(\'jh-doc-candidate-gate-modal\').close()" style="border:1px solid #d2d2d7;background:#ffffff;border-radius:999px;padding:4px 10px;font-size:12px;font-weight:700;cursor:pointer;">닫기</button>' +
                '</div>' +
                '<h3 style="margin:4px 0 6px;font-size:18px;font-weight:800;color:#1d1d1f;">판독된 사업지·토지이용·건축개요 후보를 확인해 주세요</h3>' +
                '<p style="margin:0 0 10px;font-size:13px;color:#515154;">총괄(1순위 기본) 또는 개별 블록(4-2 BL 등)을 선택해 확정하시면 지도 구역계·도면 오버레이가 즉시 투사되고 1안(기준 원안)으로 보존됩니다.</p>' +
                metaBanner +
                '<div id="jh-cand-bnd-list">' + allBndHtml + '</div>' +
                '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;">' +
                    (bnds.length ? '<button type="button" id="jh-btn-cand-use" style="height:38px;padding:0 18px;border-radius:999px;border:none;background:#0066cc;color:#ffffff;font-size:13.5px;font-weight:800;cursor:pointer;">이 자료 사용 (지도 투사 · 1안 원안 반영)</button>' : '') +
                    (bnds.length > 1 ? '<button type="button" id="jh-btn-cand-reselect" style="height:38px;padding:0 16px;border-radius:999px;border:1px solid #d2d2d7;background:#ffffff;color:#1d1d1f;font-size:13px;font-weight:700;cursor:pointer;">다른 블록/안 전환</button>' : '') +
                    '<button type="button" id="jh-btn-cand-add" style="height:38px;padding:0 16px;border-radius:999px;border:1px solid #0066cc;background:#eff6ff;color:#0066cc;font-size:13px;font-weight:700;cursor:pointer;">자료 추가</button>' +
                    '<button type="button" id="jh-btn-cand-defer" style="height:38px;padding:0 16px;border-radius:999px;border:1px solid #f59e0b;background:#fffbeb;color:#92400e;font-size:13px;font-weight:700;cursor:pointer;">보류하고 자료 정리·질의 계속하기</button>' +
                '</div>' +
            '</div>';

        dlg.querySelectorAll('.jh-cand-card').forEach(function (card) {
            card.addEventListener('click', function () {
                selectedIdx = parseInt(card.getAttribute('data-bnd-idx'), 10) || 0;
                dlg.querySelectorAll('.jh-cand-card').forEach(function (c, i) { c.classList.toggle('is-picked', i === selectedIdx); });
            });
        });
        const useBtn = dlg.querySelector('#jh-btn-cand-use');
        if (useBtn) {
            useBtn.onclick = function () {
                const chosen = bnds[selectedIdx] || {};
                const matchedOut = outs[selectedIdx] || outs[0] || {};
                const mergedFields = matchedOut.fields || {};
                _commitCandidateAction('use', {
                    candidate_id: chosen.id || '',
                    file_name: chosen.file_name || summary.file_name || '',
                    page_no: chosen.page_no || 1,
                    label: chosen.label || chosen.region_label || '',
                    area_sqm: chosen.area_sqm || 0,
                    address: (chosen.project_meta && chosen.project_meta.address) || meta.address || '',
                    boundary_status: (parseResult && parseResult.map_linkage && (parseResult.map_linkage.status || parseResult.map_linkage.match_tier)) || '',
                    fields: mergedFields,
                    land_use: chosen.land_use || {},
                    outline: chosen.outline || {},
                    unit_mix: chosen.unit_mix || [],
                    upper_plan_guidelines: chosen.upper_plan_guidelines || upGuide,
                    project_meta: chosen.project_meta || meta
                }, chosen, parseResult);
            };
        }
        const reselBtn = dlg.querySelector('#jh-btn-cand-reselect');
        if (reselBtn) {
            reselBtn.onclick = function () {
                selectedIdx = (selectedIdx + 1) % Math.max(1, bnds.length);
                dlg.querySelectorAll('.jh-cand-card').forEach(function (c, i) { c.classList.toggle('is-picked', i === selectedIdx); });
            };
        }
        const addBtn = dlg.querySelector('#jh-btn-cand-add');
        if (addBtn) {
            addBtn.onclick = function () {
                dlg.close();
                document.getElementById('jh-mindmap-bottom-file-input')?.click();
            };
        }
        const defBtn = dlg.querySelector('#jh-btn-cand-defer');
        if (defBtn) {
            defBtn.onclick = function () {
                _commitCandidateAction('defer_partial', { file_name: summary.file_name || '', page_no: 1 }, null, parseResult);
            };
        }

        if (typeof dlg.showModal === 'function') dlg.showModal();
        else dlg.setAttribute('open', 'open');
    };
})();
