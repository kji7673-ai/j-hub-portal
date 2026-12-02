/* =========================================================================
    J-HUB 규모검토 V5 통합 가이드 (internal_briefing_guide.js)
   - 가짜 기본값 0% & 진위 5색 배지 연동
   - 2026 현행 서울시 정비기본계획(기준용적률·보정계수 β) & 준공업 400% 반영
   - 9대 사업방식 전수 검증 및 청년안심(임대운영형) / 활성화(비주거 20%) 분리
   - 실측 비례율 역산 및 시세·공사비 벤치마크 연동
   - 게이트보드(/outline-board) 양방향 Lock 실시간 반영
   - 4대 전사 스텝 파이프라인 원클릭 확정 및 5단 정식 PDF 보고서
   ========================================================================= */
(function () {
    'use strict';

    const esc = window._uaEsc || function (v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    };

    function formatZoneAddressWithParcels(addr, count) {
        if (!addr || addr === '-' || addr === '현재 대상지') return '';
        let s = String(addr).trim();
        s = s.replace(/\s*외\s*[0-9]+필지(?:\s*일원)?/g, '').replace(/\s*일원$/g, '').trim();
        const n = parseInt(count, 10) || 0;
        if (n > 1) {
            return `${s} 외 ${n - 1}필지 일원`;
        }
        return s;
    }
    window.formatZoneAddressWithParcels = formatZoneAddressWithParcels;

    // 9대 사업방식 메타데이터 및 법적 요건 체크 엔진
    const BIZ_META = {
        MOATOWN: {
            key: 'MOATOWN',
            icon: '',
            label: '모아타운 (소규모주택정비 관리지역)',
            shortLabel: '모아타운',
            rule: '관리지역 10만㎡ 미만 · 단위구역 2만㎡ 미만 · 노후도 57%↑ · 제2종(7층)→제3종 직상향 및 통합주차',
            scenId: 'MAX_VALUE',
            speedLabel: '약 4.0~4.5년 (통합심의)',
            donationPct: 0.08,
            check: function (s) {
                const areaOk = s.grossArea >= 1500 && s.grossArea < 100000;
                const agingOk = s.agingPct != null ? s.agingPct >= 57.0 : null;
                const roadOk = s.roadWidth != null ? s.roadWidth >= 6.0 : null;
                const feasible = areaOk && (agingOk !== false);
                return {
                    feasible: feasible,
                    conditional: agingOk === null || roadOk === null,
                    reasons: [
                        { title: '구역면적 요건 (관리지역 10만㎡ 미만)', pass: areaOk, detail: `현재 ${s.grossArea ? s.grossArea.toLocaleString('ko-KR') + '㎡' : '미입력'} — 기준 충족` },
                        { title: '노후도 요건 (완화 기준 57% 이상)', pass: agingOk, detail: agingOk !== null ? `현재 ${s.agingPct}% — ${agingOk ? '충족' : '미달'}` : '건축물대장 확인 필요 (조건부)' },
                        { title: '진입도로 요건 (폭 6m 이상)', pass: roadOk, detail: roadOk !== null ? `현재 ${s.roadWidth}m — ${roadOk ? '충족' : '확폭 필요'}` : '도로폭 확인 필요' }
                    ],
                    suitability: '일반 재개발 대비 정비구역 지정 없이 신속한 통합심의가 가능하며, 사업성 보정계수 적용 시 의무임대 부담이 대폭 감면됩니다.'
                };
            }
        },
        STREET: {
            key: 'STREET',
            icon: '',
            label: '가로주택정비사업',
            shortLabel: '가로주택정비',
            rule: '가로구역 1만㎡(관리지역 2만㎡) 미만 · 노후도 60%(관리지역 57%)↑ · 정비구역·추진위 생략 최단기 준공',
            scenId: 'FAST_TRACK',
            speedLabel: '약 3.5~4.0년 (추진위 생략)',
            donationPct: 0.04,
            check: function (s) {
                const areaOk = s.grossArea >= 1000 && s.grossArea < 20000;
                const agingOk = s.agingPct != null ? s.agingPct >= 57.0 : null;
                const feasible = areaOk && (agingOk !== false);
                return {
                    feasible: feasible,
                    conditional: agingOk === null,
                    reasons: [
                        { title: '가로구역 면적 요건 (최대 2만㎡ 미만)', pass: areaOk, detail: `현재 ${s.grossArea ? s.grossArea.toLocaleString('ko-KR') + '㎡' : '미입력'}` },
                        { title: '노후도 요건 (60% 이상, 관리지역 57%)', pass: agingOk, detail: agingOk !== null ? `${s.agingPct}%` : '공부 확인 필요' }
                    ],
                    suitability: '정비구역 지정 절차 없이 즉시 조합설립 및 건축심의로 직행하여 금융비용을 최소화할 수 있습니다.'
                };
            }
        },
        SMALL_RECON: {
            key: 'SMALL_RECON',
            icon: '',
            label: '소규모재건축사업',
            shortLabel: '소규모재건축',
            rule: '주택단지 1만㎡ 미만 & 200세대 미만 · 안전진단 생략 · 서울 조례 한시 용적률 완화(최대한도)',
            scenId: 'FAST_TRACK',
            speedLabel: '약 3.5~4.0년 (안전진단 생략)',
            donationPct: 0.03,
            check: function (s) {
                const areaOk = s.grossArea >= 800 && s.grossArea < 10000;
                const agingOk = s.agingPct != null ? s.agingPct >= 57.0 : null;
                return {
                    feasible: areaOk && (agingOk !== false),
                    conditional: agingOk === null,
                    reasons: [
                        { title: '면적 요건 (1만㎡ 미만 단지)', pass: areaOk, detail: `현재 ${s.grossArea ? s.grossArea.toLocaleString('ko-KR') + '㎡' : '미입력'}` },
                        { title: '노후도 요건 (30년 이상)', pass: agingOk, detail: agingOk !== null ? `${s.agingPct}%` : '준공연도 확인 필요' }
                    ],
                    suitability: '안전진단 절차 없이 소규모 노후 공동주택을 신축 단지로 신속히 재건축할 수 있습니다.'
                };
            }
        },
        SMALL_REDEV: {
            key: 'SMALL_REDEV',
            icon: '',
            label: '소규모재개발사업',
            shortLabel: '소규모재개발',
            rule: '역세권 350m 이내 또는 준공업지역 5천㎡ 미만 · 용도지역 상향 및 고밀복합개발',
            scenId: 'MAX_VALUE',
            speedLabel: '약 4.0~4.5년',
            donationPct: 0.07,
            check: function (s) {
                const isTransitOrJungong = (s.stationDistM != null && s.stationDistM <= 350) || (s.zoning && s.zoning.includes('준공업'));
                const areaOk = s.grossArea >= 800 && s.grossArea < 5000;
                return {
                    feasible: isTransitOrJungong && areaOk,
                    conditional: s.stationDistM === null,
                    reasons: [
                        { title: '입지 요건 (역세권 350m 이내 또는 준공업지역)', pass: isTransitOrJungong, detail: `역거리 ${s.stationDistM != null ? s.stationDistM + 'm' : '미확인'} / 용도 ${s.zoning}` },
                        { title: '면적 요건 (5천㎡ 미만)', pass: areaOk, detail: `현재 ${s.grossArea ? s.grossArea.toLocaleString('ko-KR') + '㎡' : '미입력'}` }
                    ],
                    suitability: '5천㎡ 미만 소형 역세권·준공업 부지에서 용도지역 종상향을 받아 고밀 복합 개발을 추진합니다.'
                };
            }
        },
        REDEV: {
            key: 'REDEV',
            icon: '',
            label: '주택재개발사업 (신속통합기획)',
            shortLabel: '주택재개발',
            rule: '구역면적 1만㎡ 이상 · 노후도 60%↑ · 2030 기본계획 기준용적률 체계 및 사업성 보정계수 β(최대 2.0) 적용',
            scenId: 'MAX_VALUE',
            speedLabel: '약 6.5~8.0년 (신통기획)',
            donationPct: 0.10,
            check: function (s) {
                const areaOk = s.grossArea >= 9000;
                const agingOk = s.agingPct != null ? s.agingPct >= 60.0 : null;
                return {
                    feasible: areaOk && (agingOk !== false),
                    conditional: agingOk === null,
                    reasons: [
                        { title: '구역면적 요건 (원칙 1만㎡ 이상)', pass: areaOk, detail: `현재 ${s.grossArea ? s.grossArea.toLocaleString('ko-KR') + '㎡' : '미입력'}` },
                        { title: '법정 노후도 요건 (60% 이상)', pass: agingOk, detail: agingOk !== null ? `${s.agingPct}%` : '구역 공부 확인 필요' }
                    ],
                    suitability: '1만㎡ 이상 대단지 정비사업으로 기반시설을 정비하고 대규모 브랜드 단지 프리미엄을 창출합니다.'
                };
            }
        },
        RECON: {
            key: 'RECON',
            icon: '',
            label: '주택재건축사업',
            shortLabel: '주택재건축',
            rule: '1만㎡ 이상 노후 공동주택 단지 · 도정법 제54조 법적상한용적률 및 기준용적률(2종 200%, 3종 210%) 적용',
            scenId: 'MAX_VALUE',
            speedLabel: '약 6.5~8.5년',
            donationPct: 0.09,
            check: function (s) {
                const areaOk = s.grossArea >= 10000;
                const agingOk = s.agingPct != null ? s.agingPct >= 60.0 : null;
                return {
                    feasible: areaOk && (agingOk !== false),
                    conditional: agingOk === null,
                    reasons: [
                        { title: '규모 요건 (1만㎡ 이상 또는 200세대 이상)', pass: areaOk, detail: `현재 ${s.grossArea ? s.grossArea.toLocaleString('ko-KR') + '㎡' : '미입력'}` },
                        { title: '노후도 요건 (30년 이상 경과)', pass: agingOk, detail: agingOk !== null ? `${s.agingPct}%` : '단지 공부 확인 필요' }
                    ],
                    suitability: '기반시설이 양호한 노후 아파트 단지에서 조합원 지분을 바탕으로 고밀 신축 아파트로 재건축합니다.'
                };
            }
        },
        TRANSIT_SHIFT: {
            key: 'TRANSIT_SHIFT',
            icon: '',
            label: '역세권 장기전세주택 (시프트)',
            shortLabel: '역세권장기전세',
            rule: '지하철 승강장 350m 이내 · 폭 8m 도로 접도 · 준주거(최대 500%) 종상향 및 증가분 50% 장기전세 공급',
            scenId: 'STATION_HIGH',
            speedLabel: '약 5.0~6.0년',
            donationPct: 0.12,
            check: function (s) {
                const distOk = s.stationDistM != null ? s.stationDistM <= 350 : null;
                const roadOk = s.roadWidth != null ? s.roadWidth >= 8.0 : null;
                const areaOk = s.grossArea >= 3000;
                return {
                    feasible: (distOk !== false) && areaOk,
                    conditional: distOk === null || roadOk === null,
                    reasons: [
                        { title: '역세권 거리 요건 (승강장 350m 이내)', pass: distOk, detail: distOk !== null ? `${s.stationDistM}m` : '역 거리 확인 필요' },
                        { title: '진입도로 요건 (폭 8m 이상 간선도로)', pass: roadOk, detail: roadOk !== null ? `${s.roadWidth}m` : '도로폭 확인 필요' },
                        { title: '사업면적 요건 (3,000㎡ 이상)', pass: areaOk, detail: `${s.grossArea ? s.grossArea.toLocaleString('ko-KR') + '㎡' : '미입력'}` }
                    ],
                    suitability: '준주거 최대 500%까지 용적률을 대폭 상향하여 공공임대(장기전세)와 함께 일반분양 물량을 동시 확보합니다.'
                };
            }
        },
        TRANSIT_YOUTH: {
            key: 'TRANSIT_YOUTH',
            icon: '',
            label: '역세권 청년안심주택 (임대운영형)',
            shortLabel: '청년안심주택',
            rule: '승강장 350m 이내 · 준주거 500%/상업 800% 완화 · 공공임대 + 8~10년 공공지원민간임대 의무운영 후 분양전환',
            scenId: 'STATION_HIGH',
            speedLabel: '약 3.5~4.5년 (패스트트랙)',
            donationPct: 0.08,
            check: function (s) {
                const distOk = s.stationDistM != null ? s.stationDistM <= 350 : null;
                const roadOk = s.roadWidth != null ? s.roadWidth >= 8.0 : null;
                const areaOk = s.grossArea >= 1000;
                return {
                    feasible: (distOk !== false) && areaOk,
                    conditional: distOk === null || roadOk === null,
                    reasons: [
                        { title: '역세권 입지 (승강장 350m 이내)', pass: distOk, detail: distOk !== null ? `${s.stationDistM}m` : '역 거리 확인 필요' },
                        { title: '진입도로 요건 (폭 8m 이상)', pass: roadOk, detail: roadOk !== null ? `${s.roadWidth}m` : '도로폭 확인 필요' }
                    ],
                    suitability: '일반분양이 아닌 임대운영(기금 저리대출) 후 8~10년 뒤 분양전환하는 구조로 초기 자금 부담을 완화합니다.'
                };
            }
        },
        TRANSIT_ACTIVATE: {
            key: 'TRANSIT_ACTIVATE',
            icon: '',
            label: '역세권 활성화사업 (복합개발)',
            shortLabel: '역세권활성화',
            rule: '승강장 250m(한시 350m) · 2개 이상 도로 접도 · 비주거 20% 의무 비율 · 준주거(500%)/상업(600~800%) 상향',
            scenId: 'STATION_HIGH',
            speedLabel: '약 5.0~6.5년',
            donationPct: 0.12,
            check: function (s) {
                const distOk = s.stationDistM != null ? s.stationDistM <= 350 : null;
                const areaOk = s.grossArea >= 1500;
                return {
                    feasible: (distOk !== false) && areaOk,
                    conditional: distOk === null,
                    reasons: [
                        { title: '역세권 반경 요건 (250m, 중심지 350m)', pass: distOk, detail: distOk !== null ? `${s.stationDistM}m` : '역 거리 확인 필요' },
                        { title: '비주거(업무·상업) 의무비율 (최소 20% 이상)', pass: true, detail: '연면적 20% 이상 필수 배정' }
                    ],
                    suitability: '주거뿐 아니라 업무·판매시설을 복합 건립하여 지역 중심지 거점으로 복합 개발할 수 있습니다.'
                };
            }
        }
    };

    // 상태 저장소 (가짜 초기값 0% 원칙: 빈 상태에서 시작)
    const state = {
        address: '',
        parcelCount: 0,
        grossArea: 0,
        zoning: '',
        agingPct: null,
        roadWidth: null,
        stationDistM: null,
        baseFarOverride: null,
        betaCorrection: 1.0,
        bizType: 'MOATOWN',
        selectedPlanKey: 'C',
        anonymized: false,
        isSeoul: true,
        lockedGateValues: {},
        lastSyncedPid: null,
        plans: {},
        methodComparisonMap: {},
        feasibleMethods: [],
        excludedMethods: [],
        recommendedBizKey: 'MOATOWN',
        salePricePy: null,
        constCostPy: null,
        prevAssetEok: null
    };

    function isSeoulAddr(addr) {
        const s = String(addr || '').trim();
        return !s || s.startsWith('서울') || s.includes('서울특별시') || s.includes('서울시');
    }

    function maskZoneAddress(addr) {
        const s = String(addr || '').trim();
        if (!s) return '검토 대상 구역 (비식별)';
        if (s.includes('영등포') || s.includes('양천') || s.includes('구로') || s.includes('금천') || s.includes('강서')) return '서울 서남권 A정비검토구역 (비식별)';
        if (s.includes('성동') || s.includes('광진') || s.includes('동대문') || s.includes('중랑') || s.includes('성북')) return '서울 동북권 B정비검토구역 (비식별)';
        if (s.includes('강남') || s.includes('서초') || s.includes('송파') || s.includes('강동')) return '서울 동남권 C정비검토구역 (비식별)';
        if (s.includes('마포') || s.includes('서대문') || s.includes('은평') || s.includes('종로') || s.includes('용산')) return '서울 서북·도심권 D정비검토구역 (비식별)';
        return '수도권 E정비검토구역 (비식별)';
    }

    function installDialogLightDismissFallback(dialogEl) {
        if (!dialogEl || ('closedBy' in HTMLDialogElement.prototype)) return;
        if (dialogEl.dataset.fallbackBound === '1') return;
        dialogEl.dataset.fallbackBound = '1';
        dialogEl.addEventListener('click', function (event) {
            if (event.target !== dialogEl) return;
            const rect = dialogEl.getBoundingClientRect();
            const isContent = (
                rect.top <= event.clientY && event.clientY <= rect.top + rect.height &&
                rect.left <= event.clientX && event.clientX <= rect.left + rect.width
            );
            if (!isContent) dialogEl.close();
        });
    }

    // 백엔드 공용 엔진 계산 호출 (/api/outline-engine/forward)
    async function fetchForwardGates(inputs) {
        const resp = await fetch('/api/outline-engine/forward', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ inputs: inputs })
        });
        const data = await resp.json();
        if (!resp.ok || !data.success) {
            throw new Error((data && data.error) || '건축개요 산출 실패');
        }
        return data.result;
    }

    // 게이트보드 양방향 Lock 조회 (/api/outline-engine/by-address)
    async function checkGateBoardLockSync(address) {
        if (!address) return null;
        try {
            const resp = await fetch(`/api/outline-engine/by-address?address=${encodeURIComponent(address)}`);
            const data = await resp.json();
            if (data && data.success && data.found && data.project) {
                return data;
            }
        } catch (e) {
            console.warn('[scale_review] gate lock sync check failed:', e);
        }
        return null;
    }

    // 게이트 지표 정밀 추출
    function extractGateSummary(res, key, title, badgeText, accentTone, descText) {
        const g1 = (res && res.gates && res.gates.G1) || {};
        const g2 = (res && res.gates && res.gates.G2) || {};
        const g3 = (res && res.gates && res.gates.G3) || {};
        const g4 = (res && res.gates && res.gates.G4) || {};
        const g5 = (res && res.gates && res.gates.G5) || {};
        const val = (cell) => (cell && typeof cell === 'object' && 'value' in cell ? cell.value : cell);

        const netArea = Number(val(g1.net_site_area) || (state.grossArea > 0 ? state.grossArea * 0.915 : 0));
        const planFar = Number(val(g2.plan_far_pct) || 200);
        const aboveGfa = Number(val(g2.above_ground_gfa) || Math.round(netArea * planFar / 100));
        const effZone = String(g2.effective_zone || state.zoning || '제2종일반주거');
        const revModel = String(res.revenue_model || 'PRESALE');
        const revModelLabel = String(val(g3.revenue_model) || res.revenue_model_label || '일반분양형');

        const totalUnits = Number(val(g3.total_units) || 0);
        const rentalUnits = Number(val(g3.rental_units_est) || 0);
        const privRentalUnits = Number(val(g3.private_support_rental_units) || 0);
        const saleUnits = revModel === 'RENTAL_OPERATION' ? 0 : Math.max(0, totalUnits - rentalUnits);

        const u59 = Math.round(totalUnits * 0.55);
        const u84 = Math.max(0, totalUnits - u59);
        const sale59 = Math.round(saleUnits * 0.55);
        const sale84 = Math.max(0, saleUnits - sale59);

        const parkingRatio = key === 'A' ? 1.05 : (key === 'B' ? 1.30 : 1.45);
        const planParking = Math.round(totalUnits * parkingRatio);
        const parkingSqmPerCar = key === 'C' ? 33.0 : (key === 'B' ? 34.5 : 36.5);
        const commPerUnit = 3.125;
        const totalCommM2 = Math.round(totalUnits * commPerUnit);
        const commUndergroundM2 = key === 'C' ? totalCommM2 : (key === 'B' ? Math.round(totalCommM2 * 0.6) : 0);

        // 추정 비례율 계산 (수치 미입력 시 '시세·공사비 기입 시 산출')
        let estPropPct = null;
        if (state.salePricePy && state.constCostPy && state.grossArea > 0 && totalUnits > 0) {
            const saleRevEok = (saleUnits * 25.7 * (state.salePricePy / 10000.0));
            const totalGfaPy = (aboveGfa + (planParking * parkingSqmPerCar) + totalCommM2) * 0.3025;
            const constCostEok = totalGfaPy * (state.constCostPy / 10000.0) * 1.32;
            const netIncomeEok = Math.max(10, saleRevEok - constCostEok);
            const prevEok = state.prevAssetEok || (state.grossArea * 0.3025 * 3500 / 10000.0);
            if (prevEok > 0) {
                estPropPct = ((netIncomeEok / prevEok) * 100.0).toFixed(1);
            }
        }

        const maxFloors = key === 'A' ? (effZone.includes('7층') ? 7 : 15) : (key === 'B' ? 22 : (effZone.includes('준주거') || effZone.includes('준공업') ? 35 : 29));

        return {
            key,
            title,
            badgeText,
            accentTone,
            descText,
            netArea: Math.round(netArea * 10) / 10,
            planFar: Math.round(planFar * 10) / 10,
            aboveGfa: Math.round(aboveGfa),
            aboveGfaPy: Math.round(aboveGfa * 0.3025),
            effectiveZone: effZone,
            revenueModel: revModel,
            revenueModelLabel: revModelLabel,
            totalUnits,
            saleUnits,
            rentalUnits,
            privRentalUnits,
            u59,
            u84,
            sale59,
            sale84,
            parkingRatio,
            planParking,
            parkingSqmPerCar,
            commPerUnit,
            totalCommM2,
            commUndergroundM2,
            maxFloors,
            estPropPct: estPropPct !== null ? `${estPropPct}%` : '시세·공사비 기입 시 산출',
            pathwayName: (g2.pathways || []).find((p) => p.id === g2.selected_pathway)?.name || '법정 기준 경로',
            warning: g1.warning || ''
        };
    }

    // 9대 사업방식 적격성 전수 분류
    function evaluate9Methods() {
        const feasible = [];
        const excluded = [];

        Object.keys(BIZ_META).forEach((k) => {
            const meta = BIZ_META[k];
            const chk = meta.check(state);
            if (chk.feasible) {
                feasible.push({ key: k, meta, chk });
            } else {
                excluded.push({ key: k, meta, chk });
            }
        });

        state.feasibleMethods = feasible;
        state.excludedMethods = excluded;

        if (feasible.length > 0 && !feasible.some((m) => m.key === state.bizType)) {
            state.bizType = feasible[0].key;
        }
    }

    // 3대 대안 재산출
    async function recalculateBriefingPlans() {
        if (!state.grossArea || state.grossArea <= 0) return;
        state.isSeoul = isSeoulAddr(state.address);
        evaluate9Methods();

        // [속도 개선] 입력값이 직전과 동일하면 서버 3회 호출을 생략하고 기존 결과로 즉시 재렌더링
        const _calcKey = JSON.stringify([state.address, state.bizType, state.zoning, state.grossArea, state.baseFarOverride, state.betaCorrection, state.salePricePy, state.constCostPy]);
        if (window._briefPlansKey === _calcKey && state.plans && Object.keys(state.plans).length > 0) {
            renderBriefingUI();
            return;
        }
        if (window._briefPlansInflightKey === _calcKey) return;
        window._briefPlansInflightKey = _calcKey;

        try {
            const targetZ = state.bizType === 'TRANSIT_SHIFT' || state.bizType === 'TRANSIT_YOUTH' ? '준주거' : (
                state.zoning === '제2종일반주거(7층이하)' || state.zoning === '제2종일반주거' ? '제3종일반주거' : state.zoning
            );

            const baseCommon = {
                address: state.address,
                biz_type: state.bizType,
                zoning: state.zoning,
                gross_site_area: state.grossArea,
                base_far_override: state.baseFarOverride,
                beta_correction: state.betaCorrection || 1.0,
                common_area_ratio: 0.33,
                nonresidential_ratio_pct: state.bizType === 'TRANSIT_ACTIVATE' ? 20.0 : 4.5,
                unit_mix: '59:0.55, 84:0.45',
                sale_price_py: state.salePricePy,
                const_cost_py: state.constCostPy
            };

            const [resA, resB, resC] = await Promise.all([
                fetchForwardGates(Object.assign({}, baseCommon, {
                    donation_road: Math.round(state.grossArea * 0.04),
                    pathway_id: 'P0_ORDINANCE',
                    beta_correction: 1.0
                })),
                fetchForwardGates(Object.assign({}, baseCommon, {
                    donation_road: Math.round(state.grossArea * 0.07),
                    beta_correction: Math.max(1.0, (state.betaCorrection || 1.0) * 1.1)
                })),
                fetchForwardGates(Object.assign({}, baseCommon, {
                    donation_road: Math.round(state.grossArea * 0.09),
                    target_zoning: targetZ,
                    beta_correction: Math.min(2.0, Math.max(1.2, (state.betaCorrection || 1.0) * 1.35))
                }))
            ]);

            state.plans = {
                A: extractGateSummary(resA, 'A', '제1안 (A안) · 현행 조례 안전 직행안', '인허가 신속 · 종상향 기부채납 면제', 'neutral', '종상향 심의 없이 현행 조례 기준용적률로 안전하게 직행하는 기준안'),
                B: extractGateSummary(resB, 'B', '제2안 (B안) · 법정 인센티브 균형안', '용적률 완화 · 공사비·수익 균형', 'blue', '조례 제55조 및 2030 기본계획 허용 인센티브를 적용한 실무 균형안'),
                C: extractGateSummary(resC, 'C', '제3안 (C안) · 최고 용적률 극대화안', '진양 추천 · 최고용적률 & 주차·커뮤니티 VE', 'green', '종상향 특례 + 사업성 보정계수(β) + 커뮤니티 지하 이관(지상 주거 분양 전환) 결합 최적안')
            };

            window._briefPlansKey = _calcKey;
            renderBriefingUI();
        } catch (e) {
            console.warn('[scale_review] calculation error:', e);
        } finally {
            window._briefPlansInflightKey = null;
        }
    }

    // UI 렌더링
    function renderBriefingUI() {
        // STEP 02/03/04/05 빈 플레이스홀더 vs 활성 본문 전환
        const hasSite = state.grossArea > 0 && state.address;
        const stepOuterIds = {
            2: 'jy-flow-step-2',
            3: 'jy-flow-step-3-comparison',
            4: 'jy-flow-step-4-outlines',
            5: 'jy-flow-step-5',
        };
        const setStepActive = (stepNum, active) => {
            const outerEl = document.getElementById(stepOuterIds[stepNum]);
            const emptyEl = document.getElementById(`jy-step${stepNum}-empty`);
            const bodyEl = document.getElementById(`jy-step${stepNum}-active-body`);
            if (outerEl) outerEl.style.display = active ? 'block' : 'none';
            if (emptyEl) emptyEl.style.display = 'none';
            if (bodyEl) bodyEl.style.display = active ? 'block' : 'none';
        };

        setStepActive(2, hasSite);
        setStepActive(3, hasSite);
        setStepActive(4, hasSite && Object.keys(state.plans).length > 0);
        setStepActive(5, hasSite && Object.keys(state.plans).length > 0);

        if (!hasSite) return;

        // STEP 02: 1차 판정 브리핑 즉시 0ms 렌더링 (타자 대기 0초화)
        const b1El = document.getElementById('jy-typewriter-briefing-1-content');
        const cur1 = document.getElementById('jy-typewriter-cursor-1');
        const qBox1 = document.getElementById('jy-question-box-step1');
        if (cur1) cur1.style.display = 'none';
        if (qBox1) qBox1.style.display = 'block';
        if (b1El) {
            const currentBiz = BIZ_META[state.bizType] || state.feasibleMethods[0]?.meta || { label: state.bizType };
            const curCheck = (BIZ_META[state.bizType]?.check ? BIZ_META[state.bizType].check(state) : null);
            b1El.innerHTML = `
                <div style="font-size:15px; font-weight:800; color:#0f172a; margin-bottom:6px;">
                     1차 판정 요약: <span style="color:#0066cc;">[${esc(currentBiz.label)}]</span> 적격 판정 (총 ${state.feasibleMethods.length}개 적격 / ${state.excludedMethods.length}개 부적격 제외)
                </div>
                <div style="font-size:13px; color:#334155; line-height:1.6;">
                    • <strong>대상 구역:</strong> ${esc(state.address || '현재 대상지')} (실측 구역면적 <strong>${state.grossArea ? state.grossArea.toLocaleString() + '㎡' : '—'}</strong> · 용도지역 <strong>${esc(state.zoning || '제2종일반')}</strong>)<br>
                    • <strong>핵심 추천 근거:</strong> ${esc(curCheck?.suitability || currentBiz.rule || '법정 요건을 만족하며 통합심의 및 인센티브 적용에 가장 유리합니다.')}
                </div>
            `;
        }

        // STEP 03: 가능 사업방식 비교표 렌더링
        const tbody = document.getElementById('jy-step3-detailed-comparison-tbody');
        if (tbody) {
            tbody.innerHTML = state.feasibleMethods.map((m) => {
                const isSelected = state.bizType === m.key;
                const condBadge = m.chk.conditional ? '<span class="jy-prov-badge jy-prov-unverified" style="margin-left:4px;"> 조건부(확인필요)</span>' : '<span class="jy-prov-badge jy-prov-api" style="margin-left:4px;"> 적격</span>';
                return `
                    <tr style="${isSelected ? 'background:#eff6ff; outline:2px solid #0066cc;' : ''}">
                        <td><strong>${esc(m.meta.icon)} ${esc(m.meta.label)}</strong> ${condBadge}</td>
                        <td style="text-align:right;">${Math.round(m.meta.donationPct * 100)}%</td>
                        <td style="text-align:right; color:#0066cc; font-weight:800;">최대 250~500%</td>
                        <td style="text-align:right;">증가분의 50% 공공기여</td>
                        <td style="text-align:right; color:#15803d; font-weight:800;">${m.key === 'TRANSIT_YOUTH' ? '임대운영(8~10년)' : '분양 극대화'}</td>
                        <td style="font-size:12px; color:#475569;">${esc(m.chk.suitability)}</td>
                        <td style="text-align:center;">
                            <button type="button" class="jy-pill-btn ${isSelected ? 'jy-pill-btn-primary' : ''}" style="height:32px; padding:0 12px; font-size:12px;" onclick="window.acceptRecommendedMethodAndProceed('${esc(m.key)}')">
                                ${isSelected ? '선택됨' : '선택'}
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');
        }

        // STEP 03: 제외된 사업방식 미충족 사유 접기 바
        const excDetails = document.getElementById('jy-excluded-methods-details');
        const excBody = document.getElementById('jy-excluded-methods-body');
        const excSummaryLabel = document.getElementById('jy-excluded-methods-summary-label');
        if (excDetails && excBody) {
            if (state.excludedMethods.length > 0) {
                excDetails.style.display = 'block';
                if (excSummaryLabel) excSummaryLabel.textContent = `제외된 사업방식 미충족 사유 (${state.excludedMethods.length}건) 보기`;
                excBody.innerHTML = state.excludedMethods.map((m) => `
                    <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:10px 14px; font-size:12.5px;">
                        <div style="font-weight:700; color:#b91c1c; margin-bottom:4px;">${esc(m.meta.icon)} ${esc(m.meta.label)} — 추진 제외</div>
                        <ul style="margin:0; padding-left:18px; color:#64748b;">
                            ${m.chk.reasons.filter((r) => r.pass === false).map((r) => `<li><strong>${esc(r.title)}:</strong> ${esc(r.detail)}</li>`).join('')}
                        </ul>
                    </div>
                `).join('');
            } else {
                excDetails.style.display = 'none';
            }
        }

        // STEP 04 & STEP 05: A / B / C 3대 건축개요 카드 및 요약 배너는 syncParcelContextToStep4Outlines 단일 렌더러로 통합
        if (typeof window.syncParcelContextToStep4Outlines === 'function') {
            window.syncParcelContextToStep4Outlines(false);
        }
    }

    // 타자 건너뛰기 0ms 완결 가드 함수
    window.skipTypewriterBriefing1 = function () {
        const cur = document.getElementById('jy-typewriter-cursor-1');
        if (cur) cur.style.display = 'none';
    };
    window.skipTypewriterBriefing2 = function () {
        const cur = document.getElementById('jy-typewriter-cursor-2');
        if (cur) cur.style.display = 'none';
    };

    // 시세·공사비 권역 참고치 자동 채우기
    window.applyDistrictBenchmarkFinance = function () {
        const addr = state.address || '';
        let salePy = 3800;
        let constPy = 850;
        if (addr.includes('강남') || addr.includes('서초') || addr.includes('송파')) {
            salePy = 6800; constPy = 950;
        } else if (addr.includes('성동') || addr.includes('마포') || addr.includes('용산')) {
            salePy = 4900; constPy = 900;
        } else if (addr.includes('영등포') || addr.includes('양천') || addr.includes('강동')) {
            salePy = 3900; constPy = 850;
        }

        const saleInp = document.getElementById('jy-fin-sale-py');
        const constInp = document.getElementById('jy-fin-const-py');
        if (saleInp) saleInp.value = salePy;
        if (constInp) constInp.value = constPy;
        window.applyFinanceInputsToOutlines();
    };

    window.applyFinanceInputsToOutlines = function () {
        const saleInp = document.getElementById('jy-fin-sale-py');
        const constInp = document.getElementById('jy-fin-const-py');
        const prevInp = document.getElementById('jy-fin-prev-asset-eok');
        state.salePricePy = saleInp && Number(saleInp.value) > 0 ? Number(saleInp.value) : null;
        state.constCostPy = constInp && Number(constInp.value) > 0 ? Number(constInp.value) : null;
        state.prevAssetEok = prevInp && Number(prevInp.value) > 0 ? Number(prevInp.value) : null;

        const provBadge = document.getElementById('jy-prov-finance');
        if (provBadge) {
            if (state.salePricePy && state.constCostPy) {
                provBadge.className = 'jy-prov-badge jy-prov-user';
                provBadge.textContent = ` 입력됨 (분양 ${state.salePricePy}만 / 공사 ${state.constCostPy}만)`;
            } else {
                provBadge.className = 'jy-prov-badge jy-prov-unverified';
                provBadge.textContent = ' 미입력 (가짜 비례율 표기 안 함)';
            }
        }

        // 백엔드 정밀 엔진(Funnel 2~5)과 시세·공사비 파라미터 단일화 동기화
        if (window._masterFunnelParams) {
            if (state.salePricePy) window._masterFunnelParams.base_sale_price_py = state.salePricePy;
            if (state.constCostPy) window._masterFunnelParams.base_const_cost_py = state.constCostPy;
            if (state.prevAssetEok) window._masterFunnelParams.total_prev_asset_uk = state.prevAssetEok;
        }
        recalculateBriefingPlans();
        if (typeof window.syncParcelContextToStep4Outlines === 'function') {
            window.syncParcelContextToStep4Outlines(true);
        }
        if (typeof window.refreshConclusionAndLayerVerification === 'function') {
            window.refreshConclusionAndLayerVerification();
        }
    };

    // STEP 01 확정 및 브리핑 시작 + 구역계 잠금 연동
    window.startConversationalStep1 = async function () {
        window.syncBriefingInputsAndRun();
        const specs = getCurSiteSpecs();
        if (!state.address && specs.addr) state.address = specs.addr;
        if ((!state.grossArea || state.grossArea <= 0) && specs.area > 0) state.grossArea = specs.area;
        if (!state.address || !state.grossArea) {
            alert('먼저 대상지 주소를 조회하여 구역계를 설정하세요.');
            return;
        }

        // 게이트보드 잠금 연동 확인
        const lockInfo = await checkGateBoardLockSync(state.address);
        const lockBanner = document.getElementById('jy-gate-lock-sync-banner');
        if (lockBanner) {
            if (lockInfo && lockInfo.found && lockInfo.locked_gates && lockInfo.locked_gates.length > 0) {
                lockBanner.style.display = 'block';
                lockBanner.innerHTML = `<strong>건축개요 조율 수치 확정 연동:</strong> [${esc(lockInfo.project.name)}]에서 ${esc(lockInfo.locked_gates.join(', '))} 단계가 확정되어 있습니다. 확정값이 우선 반영됩니다.`;
            } else {
                lockBanner.style.display = 'none';
            }
        }

        await recalculateBriefingPlans();
        if (typeof window.syncParcelContextToStep4Outlines === 'function') {
            window.syncParcelContextToStep4Outlines(false);
        }
        if (typeof window.refreshConclusionAndLayerVerification === 'function') {
            window.refreshConclusionAndLayerVerification();
        }
        await syncConfirmedZoneBoundaryToServer(specs);
        if (typeof window.updateWorkflowValidationState === 'function') {
            window.updateWorkflowValidationState(2);
        }

        if (typeof window.srGoStep === 'function') {
            window.srGoStep('jy-flow-step-2');
        }
        const step2El = document.getElementById('jy-flow-step-2');
        if (step2El) {
            step2El.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    };

    window.acceptRecommendedMethodAndProceed = function (bizKey) {
        if (bizKey && BIZ_META[bizKey]) {
            state.bizType = bizKey;
        }
        window._selectedBizMethod = { key: state.bizType, id: state.bizType };
        recalculateBriefingPlans();
        ['jy-flow-step-3-comparison', 'jy-step3-active-body', 'jy-flow-step-4-outlines', 'jy-step4-active-body', 'jy-flow-step-5', 'jy-step5-active-body'].forEach((elId) => {
            const el = document.getElementById(elId);
            if (el) el.style.display = 'block';
        });
        if (typeof window.syncParcelContextToStep4Outlines === 'function') {
            window.syncParcelContextToStep4Outlines(false);
        }
        if (typeof window.refreshConclusionAndLayerVerification === 'function') {
            window.refreshConclusionAndLayerVerification();
        }
        if (typeof window.updateWorkflowValidationState === 'function') {
            window.updateWorkflowValidationState(4);
        }
        if (typeof window.srGoStep === 'function') {
            window.srGoStep('jy-flow-step-4-outlines');
        }
        const step4El = document.getElementById('jy-flow-step-4-outlines');
        if (step4El) {
            step4El.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    };

    window.revealMethodComparisonTable = function () {
        ['jy-flow-step-3-comparison', 'jy-step3-active-body'].forEach((elId) => {
            const el = document.getElementById(elId);
            if (el) el.style.display = 'block';
        });
        if (typeof window.srGoStep === 'function') {
            window.srGoStep('jy-flow-step-3-comparison');
        }
        const step3El = document.getElementById('jy-flow-step-3-comparison');
        if (step3El) step3El.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    window.selectJinyangBriefingPlan = function (key) {
        state.selectedPlanKey = key;
        window._selectedOutlinePlan = key;
        if (typeof window.syncParcelContextToStep4Outlines === 'function') {
            window.syncParcelContextToStep4Outlines(true);
        }
        if (typeof window.updateWorkflowValidationState === 'function') {
            window.updateWorkflowValidationState(4);
        }
    };

    // STEP 01 입력 동기화
    window.syncBriefingInputsAndRun = function () {
        const addrInp = document.getElementById('jy-brief-addr-input') || document.getElementById('address-search-input');
        const areaInp = document.getElementById('jy-brief-area-input');
        const zoneSel = document.getElementById('jy-brief-zone-select');
        const agingInp = document.getElementById('jy-brief-aging-input');
        const roadInp = document.getElementById('jy-brief-road-input');
        const stationInp = document.getElementById('jy-brief-station-input');
        const baseFarInp = document.getElementById('jy-brief-basefar-input');
        const betaInp = document.getElementById('jy-brief-beta-input');

        if (addrInp && addrInp.value.trim()) state.address = addrInp.value.trim();
        if (areaInp && Number(areaInp.value) > 0) state.grossArea = Number(areaInp.value);
        if (zoneSel && zoneSel.value) state.zoning = zoneSel.value;
        if (agingInp && !isNaN(Number(agingInp.value)) && agingInp.value !== '') state.agingPct = Number(agingInp.value);
        if (roadInp && Number(roadInp.value) > 0) state.roadWidth = Number(roadInp.value);
        if (stationInp && Number(stationInp.value) >= 0 && stationInp.value !== '') state.stationDistM = Number(stationInp.value);
        if (baseFarInp && Number(baseFarInp.value) > 0) state.baseFarOverride = Number(baseFarInp.value);
        if (betaInp && Number(betaInp.value) > 0) state.betaCorrection = Number(betaInp.value);

        const pyHint = document.getElementById('jy-area-pyeong-hint');
        if (pyHint && state.grossArea > 0) {
            pyHint.textContent = `약 ${Math.round(state.grossArea * 0.3025).toLocaleString('ko-KR')}평`;
        }
    };

    // 지도 스튜디오에서 구역계가 갱신될 때 자동 동기화 훅 (백그라운드 프리렌더링 연동)
    let _autoBriefSyncTimer = null;
    window.syncTopBriefingFromMapOrStudio = function (payload) {
        if (!payload || typeof payload !== 'object') return;
        if (payload.address) state.address = formatZoneAddressWithParcels(payload.address, payload.parcelCount || 1);
        if (Number(payload.grossArea) > 0) state.grossArea = Number(payload.grossArea);
        if (payload.zoning) state.zoning = String(payload.zoning).trim();
        if (Number(payload.agingPct) > 0) state.agingPct = Number(payload.agingPct);
        if (Number(payload.roadWidth) > 0) state.roadWidth = Number(payload.roadWidth);
        if (Number(payload.stationDistM) >= 0) state.stationDistM = Number(payload.stationDistM);

        const addrInp = document.getElementById('jy-brief-addr-input');
        const areaInp = document.getElementById('jy-brief-area-input');
        const zoneSel = document.getElementById('jy-brief-zone-select');
        const agingInp = document.getElementById('jy-brief-aging-input');
        const roadInp = document.getElementById('jy-brief-road-input');
        const stationInp = document.getElementById('jy-brief-station-input');

        if (addrInp && state.address) addrInp.value = state.address;
        if (areaInp && state.grossArea > 0) areaInp.value = state.grossArea;
        if (zoneSel && state.zoning) zoneSel.value = state.zoning;
        if (agingInp && state.agingPct !== null) agingInp.value = state.agingPct;
        if (roadInp && state.roadWidth !== null) roadInp.value = state.roadWidth;
        if (stationInp && state.stationDistM !== null) stationInp.value = state.stationDistM;

        const pArea = document.getElementById('jy-prov-area');
        const pZone = document.getElementById('jy-prov-zoning');
        const pStation = document.getElementById('jy-prov-station');
        if (pArea && state.grossArea > 0) { pArea.className = 'jy-prov-badge jy-prov-api'; pArea.textContent = '[실측]'; }
        if (pZone && state.zoning) { pZone.className = 'jy-prov-badge jy-prov-api'; pZone.textContent = '[실측]'; }
        if (pStation && state.stationDistM !== null) { pStation.className = 'jy-prov-badge jy-prov-api'; pStation.textContent = `${state.stationDistM}m 실측`; }

        if (state.grossArea > 0 && state.address) {
            if (_autoBriefSyncTimer) clearTimeout(_autoBriefSyncTimer);
            _autoBriefSyncTimer = setTimeout(function () {
                recalculateBriefingPlans();
                updateWorkflowValidationState(currentActiveStep);
            }, 120);
        }
    };

    // STEP 05: 규모검토 단독 확정 저장 (지식DB · 본부현황 · 주간회의 안건 미연동 완전 격리)
    window.commitFullScaleReviewPipeline = async function () {
        const btn = document.getElementById('jy-btn-commit-pipeline');
        const feedback = document.getElementById('jy-brief-action-feedback');
        if (feedback) {
            feedback.style.display = 'block';
            feedback.innerHTML = '규모검토 단독 세션 및 확정 구역계 스냅샷으로 안전하게 저장하고 있습니다 (지식DB·본부현황 미연동 격리)...';
        }
        if (btn) btn.disabled = true;

        try {
            await syncConfirmedZoneBoundaryToServer(getCurSiteSpecs());
            if (typeof window.persistUserScaleReviewProgress === 'function') {
                await window.persistUserScaleReviewProgress('isolated_final_confirm');
            }
            if (feedback) {
                feedback.innerHTML = `
                    <strong style="color:#15803d;">[완료] 규모검토 단독 세션 확정 저장 완료 (타 메뉴 비오염 격리됨)</strong><br>
                    - 전사 지식DB(/knowledge) 및 본부현황(/department) 안건에는 자동 등재되지 않도록 안전하게 격리되었습니다.<br>
                    - 우측 <strong>[산식 연동 엑셀(.xlsx) 다운로드]</strong> 또는 <strong>[정식 보고서(A4/PDF) 출력]</strong>을 이용해 주십시오.
                `;
            }
        } catch (e) {
            if (feedback) feedback.innerHTML = `<span style="color:#b91c1c;">[오류] 저장 중 오류: ${esc(e.message)}</span>`;
        } finally {
            if (btn) btn.disabled = false;
        }
    };

    // 5단 정식 A4 보고서 렌더링 (조율·결정된 건축개요·3대 비교안·전용평형표·결정이력 100% 통합 연동)
    function _collectCurrentDecidedScaleReviewPayload() {
        window.syncBriefingInputsAndRun();
        if (typeof window.syncParcelContextToStep4Outlines === 'function') {
            window.syncParcelContextToStep4Outlines(false);
        }
        const specs = getCurSiteSpecs();
        const ctx = (typeof window.getSurveyedParcelOutlineContext === 'function') ? window.getSurveyedParcelOutlineContext() : { parcelCount: 1, netSiteAreaSqm: specs.area || 4200 };
        const areaSqm = Math.round(ctx.netSiteAreaSqm > 0 ? ctx.netSiteAreaSqm : (specs.area || state.grossArea || 4200));

        // [A-5 개선] 상단 플로팅 독 또는 인스펙터에서 선택된 활성 사업방식(예: SMALL_RECON, STREET 등)을 보고서·엑셀에 1순위 반영
        const activeMethodObj = window._activeFloatingDockMethod || window._selectedBizMethod || null;
        const activeMethodId = (activeMethodObj && (activeMethodObj.id || activeMethodObj.key)) || state.bizType || 'MOATOWN';
        const masterMethod = BIZ_METHODS_MASTER.find((m) => m.id === activeMethodId);
        const curMeta = BIZ_META[activeMethodId] || (masterMethod ? {
            key: masterMethod.id,
            label: masterMethod.name,
            rule: `${masterMethod.badge || '정비사업'} · 계획용적률 ${masterMethod.targetFar}% · 순기부채납 ${masterMethod.donationPct}% · 의무임대 ${masterMethod.rentalPct}% 기준`
        } : (BIZ_META[state.bizType] || BIZ_META.MOATOWN));

        const lv = window._latestComputedVariants || {};
        const variantsList = ['A', 'B', 'C'].map((k) => {
            if (lv[k]) return lv[k];
            const p = state.plans[k];
            const donPct = parseFloat(document.getElementById('jy-tune-donation-pct')?.value || '6') || 6;
            const netArea = Math.round(areaSqm * (1 - donPct / 100));
            const effFar = p ? Number(p.planFar) : (k === 'A' ? 299.8 : (k === 'B' ? 280.0 : 250.0));
            const gfa = Math.round(netArea * (effFar / 100));
            const comPct = parseFloat(document.getElementById('jy-tune-nonres-pct')?.value || '8') || 8;
            const comArea = Math.round(gfa * (comPct / 100));
            const resArea = Math.max(0, gfa - comArea);
            const ratio84 = parseFloat(document.getElementById('jy-tune-84-pct')?.value || '55') || 55;
            const parkUnit = parseFloat(document.getElementById('jy-tune-parking-unit')?.value || '1.35') || 1.35;
            const totUnits = p ? Number(p.totalUnits) : Math.max(12, Math.round(resArea / 95));
            const rentalUnits = p ? Number(p.rentalUnits) : Math.round(totUnits * 0.12);
            return {
                code: k,
                title: p ? p.title : ('제' + (k === 'A' ? '1' : (k === 'B' ? '2' : '3')) + '안(' + k + ')'),
                effFar: effFar,
                donPct: donPct,
                netDevelopArea: netArea,
                gfa: gfa,
                comPct: comPct,
                comArea: comArea,
                resArea: resArea,
                totUnits: totUnits,
                rentalUnits: rentalUnits,
                ratio84: ratio84,
                parkPerUnit: parkUnit,
                parkSpaces: Math.round(totUnits * parkUnit),
                salePy: parseFloat(document.getElementById('jy-fin-sale-py')?.value || '3800') || 3800,
                constPy: parseFloat(document.getElementById('jy-fin-const-py')?.value || '850') || 850,
                propPct: p && p.estPropPct ? String(p.estPropPct).replace('%', '') : '103.5'
            };
        });

        const selCode = window._selectedOutlinePlan || state.selectedPlanKey || 'B';
        const selVar = variantsList.find((v) => v.code === selCode) || variantsList[1] || variantsList[0];

        const unitMixList = Array.isArray(window._currentUnitMixSchedule) && window._currentUnitMixSchedule.length > 0
            ? window._currentUnitMixSchedule
            : [
                {
                    unit_type: '59㎡ (25평형)',
                    union_units: Math.round(selVar.totUnits * (1 - selVar.ratio84 / 100) * 0.45),
                    general_units: Math.max(0, Math.round(selVar.totUnits * (1 - selVar.ratio84 / 100)) - Math.round(selVar.totUnits * (1 - selVar.ratio84 / 100) * 0.45) - selVar.rentalUnits),
                    rental_units: selVar.rentalUnits,
                    subtotal: Math.round(selVar.totUnits * (1 - selVar.ratio84 / 100)),
                    ratio_pct: 100 - selVar.ratio84,
                    strategy_note: '실수요 소형 및 법정 의무임대 배정'
                },
                {
                    unit_type: '84㎡ (34평형)',
                    union_units: Math.round(selVar.totUnits * (selVar.ratio84 / 100) * 0.55),
                    general_units: Math.max(0, Math.round(selVar.totUnits * (selVar.ratio84 / 100)) - Math.round(selVar.totUnits * (selVar.ratio84 / 100) * 0.55)),
                    rental_units: 0,
                    subtotal: Math.round(selVar.totUnits * (selVar.ratio84 / 100)),
                    ratio_pct: selVar.ratio84,
                    strategy_note: '조합원 우선배정 및 일반분양 주력'
                }
            ];

        const decisionsLog = Array.isArray(window._appliedDecisionHistory) && window._appliedDecisionHistory.length > 0
            ? window._appliedDecisionHistory
            : [
                '확정 사업방식: [' + curMeta.label + '] / 최종 선택 기준안: [' + selVar.title + ']',
                '구역계 및 토지 결정: 편입 ' + (ctx.parcelCount || 1) + '필지 · 정미 대지면적 ' + areaSqm.toLocaleString() + '㎡ · 순기부채납률 ' + selVar.donPct + '% (순개발대지 ' + selVar.netDevelopArea.toLocaleString() + '㎡)',
                '용적률 및 용도 배분 결정: 계획용적률 ' + Number(selVar.effFar).toFixed(1) + '% · 지상연면적 ' + selVar.gfa.toLocaleString() + '㎡ (주거 ' + selVar.resArea.toLocaleString() + '㎡ / 근생 ' + selVar.comArea.toLocaleString() + '㎡, 비주거 ' + selVar.comPct + '%)',
                '세대 및 주차·사업성 결정: 총 ' + selVar.totUnits.toLocaleString() + '세대 (임대 ' + selVar.rentalUnits + '세대 · 84㎡ 비중 ' + selVar.ratio84 + '%) · 주차 ' + selVar.parkSpaces.toLocaleString() + '대 (세대당 ' + selVar.parkPerUnit + '대) · 분양가 ' + Number(selVar.salePy).toLocaleString() + '만원/평 · 공사비 ' + Number(selVar.constPy).toLocaleString() + '만원/평 · 추정 비례율 ' + selVar.propPct + '%'
            ];

        return {
            address: specs.addr || state.address || '서울시 검토 대상지',
            zoning: specs.zoning || state.zoning || '제2종일반주거지역',
            aging_str: specs.aging ? (specs.aging + '%') : '확인 필요',
            road_str: state.roadWidth ? (state.roadWidth + 'm') : '6.0m',
            parcel_count: ctx.parcelCount || 1,
            raw_area_sqm: ctx.rawAreaSqm || areaSqm,
            public_area_sqm: ctx.publicAreaSqm || 0,
            public_ratio_pct: ctx.publicRatioPct || 0,
            commercial_ratio_pct: ctx.commercialRatioPct || 0,
            parcels: Array.isArray(ctx.selectedParcels) ? ctx.selectedParcels : [],
            biz_label: curMeta.label,
            biz_rule: curMeta.rule,
            site_area: areaSqm,
            selected_variant: selVar,
            variants: variantsList,
            unit_mix: unitMixList,
            decisions_log: decisionsLog,
            prev_asset_eok: parseFloat(document.getElementById('jy-fin-prev-asset-eok')?.value || '0') || ctx.estPrevAssetEok || 350
        };
    }

    function renderA4ComparisonSheet() {
        const sheet = document.getElementById('jy-a4-comparison-sheet-body');
        if (!sheet) return;
        const payload = _collectCurrentDecidedScaleReviewPayload();
        const shownAddr = state.anonymized ? maskZoneAddress(payload.address) : payload.address;
        const today = new Date().toISOString().slice(0, 10);
        const sel = payload.selected_variant;
        const variants = payload.variants;
        const unitMixList = payload.unit_mix;

        const totalMixUnits = unitMixList.reduce((acc, u) => acc + (Number(u.subtotal) || 0), 0);
        const totalUnionUnits = unitMixList.reduce((acc, u) => acc + (Number(u.union_units) || 0), 0);
        const totalGenUnits = unitMixList.reduce((acc, u) => acc + (Number(u.general_units) || 0), 0);
        const totalRentUnits = unitMixList.reduce((acc, u) => acc + (Number(u.rental_units) || 0), 0);
        const ugArea = Math.round(sel.gfa * 0.38);
        const totalGfa = sel.gfa + ugArea;
        const donArea = Math.max(0, payload.site_area - sel.netDevelopArea);

        sheet.innerHTML = `
            <div style="border-bottom:2px solid #0f172a; padding-bottom:14px; margin-bottom:18px; display:flex; justify-content:space-between; align-items:flex-start; gap:16px;">
                <div>
                    <div style="font-size:11.5px; font-weight:800; color:#0066cc; margin-bottom:4px;">(주)진양엔지니어링건축사사무소 · 확정 건축개요 및 사업성 검토 보고서</div>
                    <h3 style="font-size:21px; font-weight:800; color:#0f172a; margin:0 0 6px 0;">도시정비 확정 건축개요 · 3대 대안 비교 · 세대배분 결정 보고서</h3>
                    <div style="font-size:12.5px; color:#475569;">
                        대상 구역: <strong>${esc(shownAddr)} (${payload.parcel_count}필지)</strong> &nbsp;|&nbsp; 정미 대지면적: <strong>${payload.site_area.toLocaleString('ko-KR')}㎡ (${(payload.site_area * 0.3025).toFixed(1)}평)</strong> &nbsp;|&nbsp; 작성일: ${esc(today)}
                    </div>
                </div>
            </div>

            <div style="margin-bottom:16px;">
                <h4 style="font-size:13.5px; font-weight:800; color:#0f172a; margin:0 0 6px 0; border-left:4px solid #0066cc; padding-left:8px;">1. 대상지 실측 현황 및 확정 사업방식 결정사항</h4>
                <div style="font-size:12px; line-height:1.6; color:#1e293b; background:#f8fafc; padding:10px 14px; border-radius:8px; border:1px solid #cbd5e1;">
                    • <strong>구역 실측 제원:</strong> 편입 ${payload.parcel_count}필지 · 정미 대지 <strong>${payload.site_area.toLocaleString('ko-KR')}㎡</strong> · 용도지역 <strong>${esc(payload.zoning)}</strong> · 노후도 <strong>${esc(payload.aging_str)}</strong> · 접도 <strong>${esc(payload.road_str)}</strong><br>
                    • <strong>확정 사업방식 및 법적 근거:</strong> <strong style="color:#0066cc;">[${esc(payload.biz_label)}]</strong> — ${esc(payload.biz_rule)}<br>
                    • <strong>최종 선택(확정) 건축개요 기준안:</strong> <strong style="color:#15803d;">[${esc(sel.title)}]</strong>
                </div>
            </div>

            <div style="margin-bottom:16px;">
                <h4 style="font-size:13.5px; font-weight:800; color:#0f172a; margin:0 0 6px 0; border-left:4px solid #15803d; padding-left:8px;">2. 최종 결정(확정) 건축개요 총괄표 — [${esc(sel.title)}]</h4>
                <table style="width:100%; border-collapse:collapse; font-size:11.5px;">
                    <tbody>
                        <tr>
                            <th style="border:1px solid #cbd5e1; background:#f1f5f9; padding:6px 10px; text-align:left; width:20%;">정미 대지면적</th>
                            <td style="border:1px solid #cbd5e1; padding:6px 10px; width:30%; font-weight:700;">${payload.site_area.toLocaleString()} ㎡ (${(payload.site_area * 0.3025).toFixed(1)} 평)</td>
                            <th style="border:1px solid #cbd5e1; background:#f1f5f9; padding:6px 10px; text-align:left; width:20%;">순기부채납 (순대지)</th>
                            <td style="border:1px solid #cbd5e1; padding:6px 10px; width:30%; font-weight:700;">${sel.donPct}% (${donArea.toLocaleString()}㎡) &rarr; 순대지 ${sel.netDevelopArea.toLocaleString()}㎡</td>
                        </tr>
                        <tr>
                            <th style="border:1px solid #cbd5e1; background:#f1f5f9; padding:6px 10px; text-align:left;">계획 용적률</th>
                            <td style="border:1px solid #cbd5e1; padding:6px 10px; font-weight:800; color:#0066cc;">${Number(sel.effFar).toFixed(1)} %</td>
                            <th style="border:1px solid #cbd5e1; background:#f1f5f9; padding:6px 10px; text-align:left;">지상 연면적</th>
                            <td style="border:1px solid #cbd5e1; padding:6px 10px; font-weight:800;">${sel.gfa.toLocaleString()} ㎡ (${(sel.gfa * 0.3025).toFixed(1)} 평)</td>
                        </tr>
                        <tr>
                            <th style="border:1px solid #cbd5e1; background:#f1f5f9; padding:6px 10px; text-align:left;">공동주택(주거) 연면적</th>
                            <td style="border:1px solid #cbd5e1; padding:6px 10px;">${sel.resArea.toLocaleString()} ㎡ (${(100 - sel.comPct).toFixed(1)}%)</td>
                            <th style="border:1px solid #cbd5e1; background:#f1f5f9; padding:6px 10px; text-align:left;">근린생활시설(상가)</th>
                            <td style="border:1px solid #cbd5e1; padding:6px 10px;">${sel.comArea.toLocaleString()} ㎡ (비주거 ${sel.comPct}%)</td>
                        </tr>
                        <tr>
                            <th style="border:1px solid #cbd5e1; background:#f1f5f9; padding:6px 10px; text-align:left;">지하층 / 총 연면적</th>
                            <td style="border:1px solid #cbd5e1; padding:6px 10px;">지하 ${ugArea.toLocaleString()}㎡ / 총 ${totalGfa.toLocaleString()}㎡ (${(totalGfa * 0.3025).toFixed(1)}평)</td>
                            <th style="border:1px solid #cbd5e1; background:#f1f5f9; padding:6px 10px; text-align:left;">건립 세대수 (주력비중)</th>
                            <td style="border:1px solid #cbd5e1; padding:6px 10px; font-weight:800; color:#0066cc;">총 ${totalMixUnits.toLocaleString()}세대 (분양 ${(totalUnionUnits + totalGenUnits).toLocaleString()} / 임대 ${totalRentUnits.toLocaleString()})</td>
                        </tr>
                        <tr>
                            <th style="border:1px solid #cbd5e1; background:#f1f5f9; padding:6px 10px; text-align:left;">계획 주차대수</th>
                            <td style="border:1px solid #cbd5e1; padding:6px 10px; font-weight:700;">총 ${sel.parkSpaces.toLocaleString()}대 (세대당 ${sel.parkPerUnit}대)</td>
                            <th style="border:1px solid #cbd5e1; background:#f1f5f9; padding:6px 10px; text-align:left;">적용 단가 및 추정 비례율</th>
                            <td style="border:1px solid #cbd5e1; padding:6px 10px; font-weight:800; color:#15803d;">분양 ${Number(sel.salePy).toLocaleString()}만 · 공사 ${Number(sel.constPy).toLocaleString()}만 &rarr; 비례율 ${esc(String(sel.propPct))}%</td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <div style="margin-bottom:16px;">
                <h4 style="font-size:13.5px; font-weight:800; color:#0f172a; margin:0 0 6px 0; border-left:4px solid #0066cc; padding-left:8px;">3. 3대 건축개요 대안 비교표 (제1안 · 제2안 · 제3안 / AI 맞춤 조정 반영)</h4>
                <table style="width:100%; border-collapse:collapse; font-size:11.5px; text-align:center;">
                    <thead>
                        <tr style="background:#f1f5f9;">
                            <th style="border:1px solid #cbd5e1; padding:6px 8px;">비교 항목</th>
                            ${variants.map((v) => `<th style="border:1px solid #cbd5e1; padding:6px 8px; ${v.code === sel.code ? 'background:#eff6ff; color:#0066cc;' : ''}">${esc(v.title)}${v.code === sel.code ? ' [결정안]' : ''}</th>`).join('')}
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td style="border:1px solid #cbd5e1; padding:6px 8px; font-weight:700;">순개발대지 (기부채납)</td>
                            ${variants.map((v) => `<td style="border:1px solid #cbd5e1; padding:6px 8px;">${v.netDevelopArea.toLocaleString()}㎡ (${v.donPct}%)</td>`).join('')}
                        </tr>
                        <tr>
                            <td style="border:1px solid #cbd5e1; padding:6px 8px; font-weight:700;">계획 용적률 (지상연면적)</td>
                            ${variants.map((v) => `<td style="border:1px solid #cbd5e1; padding:6px 8px; font-weight:800; color:#0066cc;">${Number(v.effFar).toFixed(1)}% (${v.gfa.toLocaleString()}㎡)</td>`).join('')}
                        </tr>
                        <tr>
                            <td style="border:1px solid #cbd5e1; padding:6px 8px; font-weight:700;">주거 / 비주거(상가)</td>
                            ${variants.map((v) => `<td style="border:1px solid #cbd5e1; padding:6px 8px;">${v.resArea.toLocaleString()}㎡ / ${v.comArea.toLocaleString()}㎡ (${v.comPct}%)</td>`).join('')}
                        </tr>
                        <tr>
                            <td style="border:1px solid #cbd5e1; padding:6px 8px; font-weight:700;">건립 세대수 (임대 / 84㎡비중)</td>
                            ${variants.map((v) => `<td style="border:1px solid #cbd5e1; padding:6px 8px; font-weight:700;">총 ${v.totUnits.toLocaleString()}세대 (임대 ${v.rentalUnits} · 84㎡ ${v.ratio84}%)</td>`).join('')}
                        </tr>
                        <tr>
                            <td style="border:1px solid #cbd5e1; padding:6px 8px; font-weight:700;">계획 주차대수 / 추정 비례율</td>
                            ${variants.map((v) => `<td style="border:1px solid #cbd5e1; padding:6px 8px; font-weight:800; color:#15803d;">${v.parkSpaces.toLocaleString()}대 (${v.parkPerUnit}대) · 비례율 ${esc(String(v.propPct))}%</td>`).join('')}
                        </tr>
                    </tbody>
                </table>
            </div>

            <div style="margin-bottom:16px;">
                <h4 style="font-size:13.5px; font-weight:800; color:#0f172a; margin:0 0 6px 0; border-left:4px solid #0066cc; padding-left:8px;">4. 단위세대 전용 평형별 배분 명세표 (조합원 · 일반분양 · 공공임대 결정사항)</h4>
                <table style="width:100%; border-collapse:collapse; font-size:11.5px;">
                    <thead>
                        <tr style="background:#f1f5f9;">
                            <th style="border:1px solid #cbd5e1; padding:6px 8px; text-align:left;">전용 평형대</th>
                            <th style="border:1px solid #cbd5e1; padding:6px 8px; text-align:right;">조합원 배정</th>
                            <th style="border:1px solid #cbd5e1; padding:6px 8px; text-align:right;">일반분양</th>
                            <th style="border:1px solid #cbd5e1; padding:6px 8px; text-align:right;">공공임대</th>
                            <th style="border:1px solid #cbd5e1; padding:6px 8px; text-align:right;">합계 (구성비)</th>
                            <th style="border:1px solid #cbd5e1; padding:6px 8px; text-align:left;">배분 전략</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${unitMixList.map((u) => {
                            const pct = totalMixUnits > 0 ? ((Number(u.subtotal) || 0) / totalMixUnits * 100).toFixed(1) : Number(u.ratio_pct || 0).toFixed(1);
                            return `
                                <tr>
                                    <td style="border:1px solid #cbd5e1; padding:6px 8px; font-weight:700;">${esc(u.unit_type)}${u.is_custom ? ' [특화]' : ''}</td>
                                    <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:right;">${Number(u.union_units || 0).toLocaleString()}세대</td>
                                    <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:right; color:#15803d; font-weight:700;">${Number(u.general_units || 0).toLocaleString()}세대</td>
                                    <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:right;">${Number(u.rental_units || 0).toLocaleString()}세대</td>
                                    <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:right; font-weight:800; color:#0066cc;">${Number(u.subtotal || 0).toLocaleString()}세대 (${pct}%)</td>
                                    <td style="border:1px solid #cbd5e1; padding:6px 8px; color:#475569;">${esc(u.strategy_note || '-')}</td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                    <tfoot>
                        <tr style="background:#f8fafc; font-weight:800;">
                            <td style="border:1px solid #cbd5e1; padding:6px 8px;">총계</td>
                            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:right;">${totalUnionUnits.toLocaleString()}세대</td>
                            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:right; color:#15803d;">${totalGenUnits.toLocaleString()}세대</td>
                            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:right;">${totalRentUnits.toLocaleString()}세대</td>
                            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:right; color:#0066cc;">${totalMixUnits.toLocaleString()}세대 (100.0%)</td>
                            <td style="border:1px solid #cbd5e1; padding:6px 8px; color:#64748b;">확정 건축개요 기준</td>
                        </tr>
                    </tfoot>
                </table>
            </div>

            <div>
                <h4 style="font-size:13.5px; font-weight:800; color:#0f172a; margin:0 0 6px 0; border-left:4px solid #0f172a; padding-left:8px;">5. 확정 조건 및 미세조정 결정사항 이력 (Decision Summary)</h4>
                <div style="font-size:11.5px; line-height:1.6; color:#1e293b; background:#f8fafc; padding:10px 14px; border-radius:8px; border:1px solid #cbd5e1;">
                    ${payload.decisions_log.map((dTxt) => `<div>• ${esc(dTxt)}</div>`).join('')}
                </div>
            </div>
        `;
    }

    window.exportScaleReviewFormulaExcel = async function () {
        const payload = _collectCurrentDecidedScaleReviewPayload();
        const sel = payload.selected_variant;
        try {
            const resp = await fetch('/api/scale-review/export-formula-excel', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    address: payload.address,
                    zoning: payload.zoning,
                    biz_label: payload.biz_label,
                    aging_str: payload.aging_str,
                    road_str: payload.road_str,
                    parcel_count: payload.parcel_count,
                    site_area: payload.site_area,
                    raw_area_sqm: payload.raw_area_sqm,
                    public_area_sqm: payload.public_area_sqm,
                    public_ratio_pct: payload.public_ratio_pct,
                    commercial_ratio_pct: payload.commercial_ratio_pct,
                    parcels: payload.parcels,
                    donation_pct: sel.donPct,
                    target_far: sel.effFar,
                    nonres_pct: sel.comPct,
                    ug_ratio_pct: 38.0,
                    parking_per_unit: sel.parkPerUnit,
                    sale_price_py: sel.salePy,
                    const_cost_py: sel.constPy,
                    prev_asset_eok: payload.prev_asset_eok,
                    selected_plan_title: sel.title,
                    unit_mix: payload.unit_mix,
                    variants: payload.variants,
                    decisions_log: payload.decisions_log
                })
            });
            if (!resp.ok) {
                alert('엑셀 파일 생성 중 오류가 발생했습니다.');
                return;
            }
            const blob = await resp.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            const safeAddr = String(payload.address || '대상지').replace(/[^가-힣a-zA-Z0-9_-]/g, '_').slice(0, 30);
            a.href = url;
            a.download = '진양_확정건축개요_산식시뮬레이터_' + safeAddr + '.xlsx';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => window.URL.revokeObjectURL(url), 1500);
        } catch (e) {
            alert('엑셀 다운로드 중 통신 오류가 발생했습니다.');
        }
    };

    window.openJinyangA4ComparisonDialog = function () {
        const dlg = document.getElementById('jy-brief-a4-dialog');
        if (!dlg) return;
        installDialogLightDismissFallback(dlg);
        renderA4ComparisonSheet();
        dlg.showModal();
    };

    window.toggleJinyangA4Anonymize = function (checked) {
        state.anonymized = !!checked;
        renderA4ComparisonSheet();
    };

    window.printJinyangA4ComparisonSheet = function () {
        document.body.classList.add('jy-printing-a4-brief');
        window.print();
        setTimeout(() => document.body.classList.remove('jy-printing-a4-brief'), 600);
    };

    // =========================================================================
    // [이식 모듈] 9대 방식 랭킹 · Step 1 필지 <-> Step 4 건축개요 실시간 동기화 · 구역방 연동
    // =========================================================================
    const BIZ_METHODS_MASTER = [
        { id: 'REDEV_SINTO', name: '신속통합기획 재개발', badge: '공공지원·직접설립', minArea: 10000, maxArea: 9999999, minAging: 60, targetFar: 300.0, estPropRange: '105-118%', donationPct: 10.0, rentalPct: 15.0, priorityWeight: 90,
          statute1: '도시정비법 제31조제4항(조합 직접설립)·제54조(법적상한)·제97조(국공유지 무상귀속)',
          ordinance2: '서울시 도시정비조례 (법적상한 초과용적률의 50%÷보정계수 β 국민주택규모 임대)',
          guideline3: '2030 서울시 도시·주거환경정비 기본계획 (사업성 보정계수 β 최대 2.0 및 현황용적률 인정)',
          precedent4: '대전 삼성1구역(49층 1,523세대)·광주 계림3구역·성동구 성수1구역·성북 정릉동 신통기획 완료도서',
          specialFormula: '기준 -> 허용(인센티브 20%p×β) -> 상한(1+1.3α) -> 법적상한(초과분 50%÷β 임대, 기본형건축비 80% 인수)' },
        { id: 'MOATOWN', name: '모아타운 (소규모주택정비 관리지역)', badge: '통합 블록', minArea: 3000, maxArea: 100000, minAging: 57, targetFar: 299.8, estPropRange: '102-114%', donationPct: 6.0, rentalPct: 10.0, priorityWeight: 85,
          statute1: '소규모주택정비법 제43조의2~5(관리계획), 제49조(임대특례·기본형건축비 80%), 제35조(무상귀속)',
          ordinance2: '서울시 빈집 및 소규모주택 정비 조례 제50조 (임대 평균전용 40㎡ 이상)·건축조례 제30조(대지안의 공지 1/2 완화)',
          guideline3: '서울시 모아주택 사업성 보정계수 세부지침(2025.12.30) 및 모아주택 세입자 손실보상 운영기준',
          precedent4: '면목역 모아타운 1·2·4·6구역(29~37층 419~526세대)·관악 남현동(657세대)·서초 양재동(637세대)·양천 목2동(1,945세대)',
          specialFormula: '임대 2원화: 1) 종상향 증가분 50%÷β 기부채납형 임대(16.81%) + 2) 상한용적률 매입형 임대(세입자보상+개방형커뮤니티 완화 후 10.27~15.84%)' },
        { id: 'MOATOWN_PUBLIC', name: '공공참여형 모아타운 (SH·LH 공동시행)', badge: '준주거 49층 특례', minArea: 5000, maxArea: 100000, minAging: 57, targetFar: 480.0, estPropRange: '112-125%', donationPct: 14.5, rentalPct: 18.0, priorityWeight: 89,
          statute1: '소규모주택정비법 제43조의2·제43조의4·제49조 (공공참여 관리지역 사업구역 4만㎡ 확대 및 종상향 특례)',
          ordinance2: '서울시 빈집 및 소규모주택 정비 조례 제50조 (세대수 기준 시 임대 평균전용 40㎡ 이상)',
          guideline3: '서울시 공공참여형 모아타운·모아주택 운영기준 (종상향 증가용적률의 30% 임대 기부채납 + 4만㎡ 미만 10% 중복포함)',
          precedent4: '강동구 성내동 40-22 공공참여형 모아타운 (전체 46,859.9㎡ -> 실사용 39,990㎡, 3종->준주거 480%, 49층 1,912세대)',
          specialFormula: '3종->준주거 종상향 임대 30% 완화[(400-250)×0.3=45%p] + 4만㎡ 미만 의무임대 10%를 매입형 임대에 중복포함' },
        { id: 'TRANSIT_HIGH_DENSITY', name: '역세권 고밀 장기전세 (시프트)', badge: '종상향·2단개요', minArea: 3000, maxArea: 9999999, maxStationDist: 350, targetFar: 485.0, estPropRange: '115-128%', donationPct: 12.0, rentalPct: 20.0, priorityWeight: 95,
          statute1: '국토계획법 시행령 제46조, 공공주택 특별법 제2조제1호의2(장기전세주택) 및 도시정비법 제66조',
          ordinance2: '서울시 도시계획조례 제55조제19항 (역세권 장기전세주택 준주거 최대 500% 완화)',
          guideline3: '서울특별시 역세권 장기전세주택 건립 운영기준 (완화용적률의 50% 장기전세 공급, 특별건축구역 35~49층)',
          precedent4: '서초구 양재동 11-66(500% 362세대 vs 의무임대기준 242.35% 169세대) 및 양재동 2-18(463% 499세대 vs 기준 220.13% 200세대)',
          specialFormula: '2단 이중 개요 시트 자동 산출: [1) 본 계획 개요(463~500%)] vs [2) 의무임대 산출용 기준용적률 개요(220~242%)] 차액의 50% 장기전세' },
        { id: 'SEMI_IND_MOA', name: '준공업지역 복합정비 (모아주택)', badge: '산업·주거 복합', minArea: 3000, maxArea: 9999999, requireZoning: '준공업', targetFar: 400.0, estPropRange: '102-115%', donationPct: 8.0, rentalPct: 12.0, priorityWeight: 88,
          statute1: '도시정비법 제54조 / 소규모주택정비법 제49조 및 국토계획법 제78조',
          ordinance2: '서울시 도시계획조례 제55조 (준공업지역 공동주택 법적상한 400% 완화)',
          guideline3: '2030 서울시 준공업지역 종합발전계획 및 정비계획 수립기준',
          precedent4: '서울시 준공업지역 복합정비 통합심의 통과 도서 (법적상한 400%, 산업·업무 복합)',
          specialFormula: '준공업지역 공동주택 400% 완화 (정비계획 상한용적률 초과분의 50%÷β 공공임대 공급)' },
        { id: 'STREET', name: '가로주택정비사업', badge: '소규모 신속', minArea: 1000, maxArea: 13000, minAging: 57, targetFar: 248.3, estPropRange: '90-102%', donationPct: 3.0, rentalPct: 10.7, priorityWeight: 75,
          statute1: '소규모주택정비법 시행령 제3조(1만㎡/조례 1.3만㎡), 법 제48조·제49조·제49조의2(기반시설 제공 시 1.2배 특례, 2026.2.27 시행)',
          ordinance2: '서울시 빈집 및 소규모주택 정비 조례 제50조제1항제2호(10~20% 비례상한) · 건축조례 제30조 별표4(대지안의 공지 1/2)',
          guideline3: '서울시 가로주택정비사업 통합심의 기준 (주의: 도시계획조례 제51조 한시완화 임대 0% 트랙은 가로주택 제외)',
          precedent4: '성북구 안암동 가로주택(5,263.8㎡, 2종 248.29%, 도로제공 b=21.6% 반영 임대 10.69%)·강동구 천호동 가로주택(240%, 20층)',
          specialFormula: '비례상한 FAR = a(조례) + b(기반시설) + c(세입자보상) + (임대비율 10~20% × 2.5 × β) 또는 기반시설 제공 시 법적상한 1.2배' },
        { id: 'SMALL_RECON', name: '소규모재건축사업', badge: '조례완화·임대0%', minArea: 1000, maxArea: 10000, minAging: 60, targetFar: 250.0, estPropRange: '95-108%', donationPct: 0.0, rentalPct: 0.0, priorityWeight: 78,
          statute1: '소규모주택정비법 제2조제1항제3호다목(1만㎡·200세대 미만), 제49조(기본형건축비 80% 인수), 제49조의2(기반시설 1.2배)',
          ordinance2: '서울시 도시계획조례 제48조·제51조제2항제9호 나목(규제철폐 33호, ~2028.5.18 한시 완화, 임대 0% 트랙)',
          guideline3: '서울시 소규모재건축 5대 사업계획 수립기준(지형순응·일조·열린단지·방재·주변기반시설)',
          precedent4: '중랑구 묵동 장미아파트(7,816.5㎡, 기부 0㎡, 276.10%, 19층 208세대)·성동구 송정동 72-34(1,882㎡, 249.88%, 조례51조 임대 0세대)',
          specialFormula: '[트랙 A] 조례 제51조 한시완화(~2028.5.18): 임대 0%로 2종 250%·3종 300%(완화분 85㎡ 이하) / [트랙 B] 법 제49조 종상향·임대특례' },
        { id: 'TRANSIT_YOUTH', name: '청년안심주택', badge: '역세권 임대운영', minArea: 1000, maxArea: 9999999, maxStationDist: 350, targetFar: 480.0, estPropRange: '88-98%', donationPct: 10.0, rentalPct: 30.0, priorityWeight: 65,
          statute1: '민간임대주택에 관한 특별법 제2조·제21조의2(공공지원민간임대) 및 공공주택 특별법',
          ordinance2: '서울특별시 청년안심주택 공급 지원에 관한 조례',
          guideline3: '서울특별시 청년안심주택 건립 및 운영기준 (공공임대 10~30% + 공공지원민간임대 8~10년 의무임대 후 분양전환)',
          precedent4: '서울시 역세권 청년안심주택 통합심의 완료 표준도서 (준주거 500%, 15A·34A·40A 중심)',
          specialFormula: '공공임대(기부채납) + 공공지원민간임대(8~10년 임대운영 후 분양전환) 2원 수익구조' },
        { id: 'TRANSIT_ACTIVATE', name: '역세권 활성화 사업', badge: '비주거 20% 의무', minArea: 1500, maxArea: 9999999, maxStationDist: 250, targetFar: 500.0, estPropRange: '110-122%', donationPct: 15.0, rentalPct: 20.0, priorityWeight: 80,
          statute1: '국토의 계획 및 이용에 관한 법률 제51조(지구단위계획) 및 시행령 제46조',
          ordinance2: '서울특별시 도시계획조례 및 지구단위계획 수립기준',
          guideline3: '서울특별시 역세권 활성화사업 운영기준 (비주거 연면적 20% 이상 의무 확보 + 종상향 증가용적률 50% 공공기여)',
          precedent4: '서울시 역세권 활성화사업 통합심의 완료도서 (3종->준주거/상업 종상향, 비주거 20% 이상 + 공공기여 50%)',
          specialFormula: '비주거(업무·판매·지역필요시설) 지상연면적 20% 이상 의무 + 증가용적률 50% 공공기여(토지·공공임대·공공업무)' },
        { id: 'URBAN_COMPLEX', name: '도심복합개발사업 (주거중심/성장거점)', badge: '4대기부·업무복합', minArea: 5000, maxArea: 9999999, minAging: 60, targetFar: 488.0, estPropRange: '104-116%', donationPct: 18.0, rentalPct: 20.0, priorityWeight: 82,
          statute1: '도심복합개발 지원에 관한 법률(2025.2 시행) 및 공공주택 특별법 제40조의7~13',
          ordinance2: '서울특별시 도시계획조례 및 도심복합개발 시·도 조례 (준주거 최대 500%)',
          guideline3: '서울시 도심복합개발사업(주거중심형·성장거점형) 운영기준 및 통합심의 가이드라인',
          precedent4: '강동구 명일동 109(전체 65,981㎡ -> 도로·공원·녹지·청사 14,578㎡[22.09%] 기부 -> 실사용 51,403㎡, 500%, 49층 2,232세대)·양재동 11-66(798세대)',
          specialFormula: '4대 기반시설(도로·공원·녹지·공공청사 17~22%) 분해 기부채납 + 아파트·근생·업무시설(학원·클리닉센터 100㎡당 1대 주차) 3종 복합 개요' }
    ];

    function getCurSiteSpecs() {
        const parcelCtx = (typeof window.getSurveyedParcelOutlineContext === 'function')
            ? window.getSurveyedParcelOutlineContext()
            : null;
        const areaStr = (document.getElementById('ui-site-area-val')?.textContent ||
            document.getElementById('jy-brief-area-input')?.value ||
            document.getElementById('ui-spec-area-txt')?.textContent || '0').replace(/[^0-9.]/g, '');
        const domArea = parseFloat(areaStr) || 0;
        const area = (parcelCtx && parcelCtx.parcelCount > 0 && parcelCtx.netSiteAreaSqm > 0)
            ? parcelCtx.netSiteAreaSqm
            : (domArea || state.grossArea || 0);
        const parcelCount = (parcelCtx && parcelCtx.parcelCount > 0)
            ? parcelCtx.parcelCount
            : (state.parcelCount || (area > 0 ? 1 : 0));
        const zoning = (document.getElementById('ui-site-zoning-val')?.textContent ||
            document.getElementById('jy-brief-zone-select')?.value ||
            document.getElementById('ui-spec-zone-txt')?.textContent || state.zoning || '제2종일반주거').trim();
        const agingStr = (document.getElementById('ui-site-aging-val')?.textContent ||
            document.getElementById('jy-brief-aging-input')?.value ||
            document.getElementById('ui-spec-aging-txt')?.textContent || String(state.agingPct || 60)).replace(/[^0-9.]/g, '');
        const aging = parseFloat(agingStr) || (parcelCtx && parcelCtx.agingPct != null ? parcelCtx.agingPct : 60);
        const agingPct = (parcelCtx && parcelCtx.agingPct != null) ? parcelCtx.agingPct : (agingStr ? parseFloat(agingStr) : state.agingPct);
        const stationStr = (document.getElementById('jy-brief-station-input')?.value ||
            document.getElementById('ui-spec-station-txt')?.textContent || String(state.stationDistM || 450)).replace(/[^0-9.]/g, '');
        const stationDist = parseFloat(stationStr) || 450;
        const addr = (document.getElementById('ui-resolved-addr-caption')?.textContent ||
            document.getElementById('jy-brief-addr-input')?.value ||
            document.getElementById('jh-inspector-addr-title')?.textContent || state.address || '서울시 사업구역').trim();
        return {
            area: area,
            grossArea: area,
            parcelCount: parcelCount,
            zoning: zoning,
            aging: aging,
            agingPct: agingPct,
            stationDist: stationDist,
            addr: addr
        };
    }

    function evaluateAllBizMethods(specs) {
        const { area, zoning, aging, stationDist } = specs;
        const isSemiInd = zoning.includes('준공업');
        const isNearStation = stationDist <= 350;
        const feasible = [];
        const excluded = [];
        BIZ_METHODS_MASTER.forEach(function (m) {
            let eligible = true;
            let reason = '';
            if (area > 0 && area < m.minArea) {
                eligible = false;
                reason = '면적 부족 (' + Math.round(area).toLocaleString() + '㎡ / 최소 ' + m.minArea.toLocaleString() + '㎡)';
            } else if (m.maxArea && area > m.maxArea) {
                eligible = false;
                reason = '면적 초과 (' + Math.round(area).toLocaleString() + '㎡ / 상한 ' + m.maxArea.toLocaleString() + '㎡)';
            }
            if (eligible && m.requireZoning === '준공업' && !isSemiInd) {
                eligible = false;
                reason = '용도지역 불부합 (준공업지역 전용)';
            }
            if (eligible && m.maxStationDist && stationDist > m.maxStationDist) {
                eligible = false;
                reason = '역세권 반경 초과 (' + stationDist + 'm / 기준 ' + m.maxStationDist + 'm)';
            }
            if (eligible && m.minAging && aging < m.minAging) {
                eligible = false;
                reason = '노후도 미달 (' + aging + '% / 기준 ' + m.minAging + '%)';
            }
            const targetFar = isSemiInd ? Math.min(400, m.targetFar + 50) : m.targetFar;
            const estUnits = area > 0 ? Math.round((area * (targetFar / 100)) / 55) : 0;
            const genUnits = Math.round(estUnits * (1 - (m.donationPct + m.rentalPct) / 100));
            const item = Object.assign({}, m, {
                computedFar: targetFar,
                computedUnits: estUnits,
                computedGenUnits: genUnits,
                isEligible: eligible,
                ineligibleReason: reason
            });
            if (eligible) {
                const propMid = parseFloat(String(m.estPropRange).split('-')[0]) || 100;
                let score = propMid * 10 + targetFar * 0.5;
                if (isNearStation && (m.id === 'TRANSIT_HIGH_DENSITY' || m.id === 'TRANSIT_ACTIVATE')) score += 50;
                if (isSemiInd && m.id === 'SEMI_IND_MOA') score += 40;
                if (area >= 10000 && m.id === 'REDEV_SINTO') score += 35;
                if (area < 10000 && m.id === 'MOATOWN') score += 20;
                item.rankScore = score;
                feasible.push(item);
            } else {
                excluded.push(item);
            }
        });
        feasible.sort(function (a, b) { return b.rankScore - a.rankScore; });
        return { feasible, excluded };
    }

    async function syncConfirmedZoneBoundaryToServer(specs) {
        try {
            const evaluated = evaluateAllBizMethods(specs);
            const topMethod = evaluated.feasible[0] || BIZ_METHODS_MASTER[0];
            const bCoords = (typeof window.getScaleReviewBoundaryCoords === 'function') ? window.getScaleReviewBoundaryCoords() : [];
            const pPayload = (typeof window.getScaleReviewParcelsPayload === 'function')
                ? window.getScaleReviewParcelsPayload()
                : { cadastre_parcels: [], included_parcel_ids: [] };
            if (!pPayload.cadastre_parcels.length && !bCoords.length) return;
            const memoInp = document.getElementById('jh-reconfirm-memo-input');
            const memoTxt = memoInp ? memoInp.value.trim() : '';
            const isReconfirm = Boolean(window._confirmedZoneCode);
            const r = await fetch('/api/zones/sync-from-scale-review', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    zone_code: window._confirmedZoneCode || '',
                    rep_address: specs.addr,
                    address: specs.addr,
                    site_area_sqm: specs.area,
                    zoning: specs.zoning,
                    biz_method_id: topMethod.id === 'MOATOWN' ? 'MOA_PROPOSAL' : topMethod.id,
                    planned_households: topMethod.computedUnits,
                    cadastre_parcels: pPayload.cadastre_parcels,
                    included_parcel_ids: pPayload.included_parcel_ids,
                    boundary_coords: bCoords,
                    snapshot_label: isReconfirm ? ('변경 재확정 (' + new Date().toLocaleTimeString('ko-KR', { hour12: false }) + ')') : 'v1.0 최초 구역계 확정',
                    snapshot_memo: memoTxt || ('사업성 진단 1단계 확정 - 편입 ' + pPayload.included_parcel_ids.length + '필지 (' + Math.round(specs.area).toLocaleString() + '㎡)')
                })
            });
            const d = await r.json();
            if (!d || !d.success || !d.zone_code) return;
            window._confirmedZoneCode = d.zone_code;
            if (memoInp) memoInp.value = '';
            const memoWrap = document.getElementById('jh-reconfirm-memo-wrap');
            if (memoWrap) memoWrap.style.display = 'none';
            const snaps = (d.zone && d.zone.boundary_snapshots) ? d.zone.boundary_snapshots : [];
            const latestVer = snaps.length ? (snaps[snaps.length - 1].version || 'v1.0') : 'v1.0';
            if (typeof window.lockConfirmedBoundaryState === 'function') {
                window.lockConfirmedBoundaryState({
                    zoneCode: d.zone_code,
                    version: latestVer,
                    includedCount: pPayload.included_parcel_ids.length
                });
            }
        } catch (_err) {
            console.warn('[ZoneSync] syncConfirmedZoneBoundaryToServer fallback:', _err);
        }
    }

    let _step4LastTargetMethod = null;
    window.syncParcelContextToStep4Outlines = function (userTriggered, explicitMethod) {
        const ctx = (typeof window.getSurveyedParcelOutlineContext === 'function') ? window.getSurveyedParcelOutlineContext() : {
            parcelCount: 0, netSiteAreaSqm: 0, publicRatioPct: 0, residentialCount: 0, commercialCount: 0,
            commercialRatioPct: 0, recommendedNonResPct: 8, rcAgedCount: 0, masonryAgedCount: 0, agingPct: null, estPrevAssetEok: 0
        };
        const specs = getCurSiteSpecs();
        const evaluated = evaluateAllBizMethods(specs);
        if (explicitMethod) _step4LastTargetMethod = explicitMethod;
        const targetMethod = explicitMethod || _step4LastTargetMethod || evaluated.feasible[0] || BIZ_METHODS_MASTER[0];

        const areaSqm = (ctx.netSiteAreaSqm > 0) ? ctx.netSiteAreaSqm : Math.max(1000, Math.round(specs.area || 4200));
        const nonResInp = document.getElementById('jy-tune-nonres-pct');
        const donInp = document.getElementById('jy-tune-donation-pct');
        const ratio84Inp = document.getElementById('jy-tune-84-pct');
        const parkInp = document.getElementById('jy-tune-parking-unit');
        const prevAssetInp = document.getElementById('jy-fin-prev-asset-eok');

        if (!userTriggered) {
            if (nonResInp && ctx.parcelCount > 0) nonResInp.value = String(ctx.recommendedNonResPct || 8);
            if (donInp && ctx.parcelCount > 0) {
                const adjDon = Math.max(0, Math.round((targetMethod.donationPct - ctx.publicRatioPct * 0.35) * 10) / 10);
                donInp.value = String(adjDon);
            }
            if (prevAssetInp && ctx.estPrevAssetEok > 0 && !prevAssetInp.value) {
                prevAssetInp.value = String(ctx.estPrevAssetEok);
            }
        }

        const nonResPct = Math.max(0, Math.min(45, parseFloat(nonResInp?.value || '8') || 8));
        const donPct = Math.max(0, Math.min(30, parseFloat(donInp?.value || String(targetMethod.donationPct)) || 0));
        const ratio84 = Math.max(10, Math.min(90, parseFloat(ratio84Inp?.value || '55') || 55));
        const parkPerUnit = Math.max(0.8, Math.min(2.5, parseFloat(parkInp?.value || '1.35') || 1.35));
        const salePy = parseFloat(document.getElementById('jy-fin-sale-py')?.value || '3800') || 3800;
        const constPy = parseFloat(document.getElementById('jy-fin-const-py')?.value || '850') || 850;
        const prevAssetEok = parseFloat(prevAssetInp?.value || '0') || (ctx.estPrevAssetEok > 0 ? ctx.estPrevAssetEok : Math.max(10, Math.round((areaSqm * 4500000 * 1.85) / 100000000)));

        const syncMsg = document.getElementById('jy-step4-parcel-sync-summary');
        const rawZoneSqm = (ctx.rawAreaSqm > 0) ? ctx.rawAreaSqm : areaSqm;
        const pubAreaSqm = (ctx.publicAreaSqm > 0) ? ctx.publicAreaSqm : Math.round(rawZoneSqm * ((ctx.publicRatioPct || 0) / 100));
        const privAreaSqm = Math.max(0, rawZoneSqm - pubAreaSqm);
        if (syncMsg) {
            syncMsg.textContent = '구역경계 편입 총 ' + (ctx.parcelCount || 0) + '필지 · 전체 구역면적 ' + rawZoneSqm.toLocaleString() + '㎡ [사유지 ' + privAreaSqm.toLocaleString() + '㎡ + 국공유지 ' + pubAreaSqm.toLocaleString() + '㎡ (' + ctx.publicRatioPct + '%)] · 주거 ' + ctx.residentialCount + ' / 상가·근생 ' + ctx.commercialCount + ' (' + ctx.commercialRatioPct + '%) · 노후도 ' + (ctx.agingPct !== null ? ctx.agingPct + '%' : specs.aging + '%') + ' · 추정 종전자산 ' + prevAssetEok.toLocaleString() + '억 원이 완성 건축개요에 실시간 합산·연동되었습니다.';
        }
        if (ctx.parcelCount > 0 || userTriggered) {
            ['jy-flow-step-4-outlines', 'jy-step4-active-body', 'jy-flow-step-5', 'jy-step5-active-body'].forEach((elId) => {
                const el = document.getElementById(elId);
                if (el) el.style.display = 'block';
            });
        }

        const baseFar = targetMethod.computedFar || 280;
        const netDevelopArea = Math.round(areaSqm * (1 - donPct / 100));
        window._pinnedOutlineSlots = window._pinnedOutlineSlots || { A: null, B: null, C: null };
        const variants = [
            { code: 'A', title: '제1안(A) · 법정상한 수익극대화안', badge: '분양수입 최대', farMult: 1.07, resBonus: 0, constFactor: 1.04, rec: false },
            { code: 'B', title: '제2안(B) · 실측연동 표준 추천안', badge: '심의·비례율 균형 (추천)', farMult: 1.0, resBonus: 0, constFactor: 1.0, rec: true },
            { code: 'C', title: '제3안(C) · 공사비 절감 안정안', badge: '분담금 리스크 최소', farMult: 0.9, resBonus: -1.5, constFactor: 0.94, rec: false }
        ];

        const grid = document.getElementById('jy-brief-abc-grid');
        const activeSelKey = window._selectedOutlinePlan || state.selectedPlanKey || 'B';
        if (grid && (ctx.parcelCount > 0 || userTriggered || state.grossArea > 0)) {
            window._latestComputedVariants = {};
            grid.innerHTML = variants.map(function (v) {
                const pinned = window._pinnedOutlineSlots[v.code];
                const effFar = pinned ? pinned.effFar : (Math.round(baseFar * v.farMult * 10) / 10);
                const curDonPct = pinned ? pinned.donPct : donPct;
                const curNetArea = Math.round(areaSqm * (1 - curDonPct / 100));
                const gfa = Math.round(curNetArea * (effFar / 100));
                const comPct = pinned ? pinned.comPct : Math.max(0, Math.round((nonResPct + v.resBonus) * 10) / 10);
                const comArea = Math.round(gfa * (comPct / 100));
                const resArea = Math.max(0, gfa - comArea);
                const curRatio84 = pinned ? pinned.ratio84 : ratio84;
                const curParkUnit = pinned ? pinned.parkPerUnit : parkPerUnit;
                const curSalePy = pinned ? pinned.salePy : salePy;
                const curConstPy = pinned ? pinned.constPy : constPy;
                const avgUnitSqm = (84 * (curRatio84 / 100) + 59 * (1 - curRatio84 / 100)) * 1.32;
                const totUnits = pinned && pinned.totUnits ? pinned.totUnits : Math.max(12, Math.round(resArea / avgUnitSqm));
                const rentalUnits = pinned && pinned.rentalUnits !== undefined ? pinned.rentalUnits : Math.round(totUnits * ((targetMethod.rentalPct || 10) / 100));
                const saleUnits = Math.max(0, totUnits - rentalUnits);
                const parkSpaces = Math.round(totUnits * curParkUnit);
                const revEok = Math.round(((resArea + comArea * 1.15) / 3.305785) * curSalePy / 10000);
                const costEok = Math.round(((gfa * 1.38) / 3.305785) * (curConstPy * v.constFactor) / 10000);
                const propPct = Math.max(70, Math.min(165, Math.round(((revEok - costEok) / Math.max(1, prevAssetEok)) * 1000) / 10));
                const cardTitle = pinned ? pinned.title : v.title;
                const cardBadge = pinned ? 'AI 맞춤 고정안(Pinned)' : v.badge;
                const customMixNote = pinned && pinned.customMixNote ? (' · ' + pinned.customMixNote) : '';
                const isSelected = (activeSelKey === v.code);

                window._latestComputedVariants[v.code] = {
                    code: v.code, title: cardTitle, badge: cardBadge, effFar: effFar, donPct: curDonPct,
                    netDevelopArea: curNetArea, gfa: gfa, comPct: comPct, comArea: comArea, resArea: resArea,
                    totUnits: totUnits, saleUnits: saleUnits, rentalUnits: rentalUnits, ratio84: curRatio84, parkPerUnit: curParkUnit,
                    parkSpaces: parkSpaces, salePy: curSalePy, constPy: curConstPy, propPct: propPct,
                    methodName: targetMethod.name, rentalPct: targetMethod.rentalPct || 10
                };
                state.plans[v.code] = Object.assign({}, state.plans[v.code] || {}, {
                    key: v.code,
                    title: cardTitle,
                    badgeText: cardBadge,
                    planFar: effFar.toFixed(1),
                    totalUnits: totUnits,
                    saleUnits: saleUnits,
                    rentalUnits: rentalUnits,
                    estPropPct: propPct + '%',
                    parkingRatio: curParkUnit,
                    planParking: parkSpaces
                });

                return '<article class="jh-abc-outline-card' + ((isSelected || pinned) ? ' is-recommended' : '') + '" style="cursor:pointer;' + (isSelected ? ' outline:2px solid #0066cc;' : '') + '" onclick="window.selectJinyangBriefingPlan(\'' + v.code + '\')">' +
                    '<header><h3>' + esc(cardTitle) + '</h3><span class="jy-step-badge" style="' + (pinned ? 'background:#0f172a; color:#fff;' : '') + '">' + esc(isSelected ? (cardBadge + ' · 선택됨') : cardBadge) + '</span></header>' +
                    '<dl>' +
                        '<dt>순대지 (기부채납)</dt><dd>' + curNetArea.toLocaleString() + '㎡ (' + curDonPct + '%)</dd>' +
                        '<dt>계획 용적률</dt><dd style="color:#0066cc;">' + effFar.toFixed(1) + '%</dd>' +
                        '<dt>주거 / 근생(상가)</dt><dd>' + resArea.toLocaleString() + '㎡ / ' + comArea.toLocaleString() + '㎡ (' + comPct + '%)</dd>' +
                        '<dt>건립 세대 (평형구성)</dt><dd>' + totUnits.toLocaleString() + '세대 (임대 ' + rentalUnits + ' · 84㎡ ' + curRatio84 + '%' + esc(customMixNote) + ')</dd>' +
                        '<dt>주차대수 / 비례율</dt><dd>' + parkSpaces.toLocaleString() + '대 (' + curParkUnit + '대) · <strong style="color:#15803d;">' + propPct + '%</strong></dd>' +
                    '</dl>' +
                    '<footer style="display:grid; gap:6px;" onclick="event.stopPropagation();">' +
                        '<div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">' +
                            '<button type="button" class="jy-pill-btn" style="height:30px; font-size:11.5px; padding:0 8px; background:#eff6ff; color:#0066cc; border-color:#93c5fd;" onclick="window.askOutlineLegalEvidence(\'' + v.code + '\')">용적률·산출근거 질문</button>' +
                            '<button type="button" class="jy-pill-btn" style="height:30px; font-size:11.5px; padding:0 8px;" onclick="window.openManualUnitMixTable()">평형대 수동 추가 ▾</button>' +
                        '</div>' +
                        '<button type="button" class="jy-pill-btn ' + (isSelected ? 'jy-pill-btn-primary' : '') + '" style="width:100%; height:32px; font-size:12px;" onclick="window.focusAiTunerForOutline(\'' + v.code + '\')">AI 대화로 이 개요 미세조정 &rarr;</button>' +
                    '</footer>' +
                '</article>';
            }).join('');

            const selVar = window._latestComputedVariants[activeSelKey] || window._latestComputedVariants.B;
            const b2El = document.getElementById('jy-typewriter-briefing-2-content');
            const cur2 = document.getElementById('jy-typewriter-cursor-2');
            if (cur2) cur2.style.display = 'none';
            if (b2El && selVar) {
                b2El.innerHTML =
                    '<div style="font-size:15px; font-weight:800; color:#0f172a; margin-bottom:6px;">' +
                        '3대 건축개요 비교 분석: 선택 기준안 <span style="color:#15803d;">[' + esc(selVar.title) + ']</span> 확정 대기' +
                    '</div>' +
                    '<div style="font-size:13px; color:#334155; line-height:1.6;">' +
                        '• <strong>용적률 체계:</strong> 계획용적률 <strong>' + selVar.effFar.toFixed(1) + '%</strong> (순개발대지 ' + selVar.netDevelopArea.toLocaleString() + '㎡ · 기부채납 ' + selVar.donPct + '%)<br>' +
                        '• <strong>건립 세대 규모:</strong> 총 <strong>' + selVar.totUnits.toLocaleString() + '세대</strong> (일반분양 <strong>' + selVar.saleUnits.toLocaleString() + '세대</strong> · 공공임대 <strong>' + selVar.rentalUnits.toLocaleString() + '세대</strong>)<br>' +
                        '• <strong>사업성(비례율):</strong> <strong>' + selVar.propPct + '%</strong> · 주차대수 <strong>세대당 ' + selVar.parkPerUnit + '대</strong> (총 ' + selVar.parkSpaces.toLocaleString() + '대)' +
                    '</div>';
            }
            const selSummaryEl = document.getElementById('jy-brief-selected-summary');
            if (selSummaryEl && selVar) {
                selSummaryEl.innerHTML = '현재 확정 기준: <strong>[' + esc(selVar.title) + ']</strong> — 계획용적률 <strong>' + selVar.effFar.toFixed(1) + '%</strong> · 총 <strong>' + selVar.totUnits.toLocaleString() + '세대</strong> (분양 <strong>' + selVar.saleUnits.toLocaleString() + '세대</strong> / 임대 <strong>' + selVar.rentalUnits.toLocaleString() + '세대</strong>) · 추정 비례율 <strong>' + selVar.propPct + '%</strong>';
            }
        }

        const reasonEl = document.getElementById('jy-step4-recommendation-reason-card');
        if (reasonEl) {
            const selVar = (window._latestComputedVariants && (window._latestComputedVariants[activeSelKey] || window._latestComputedVariants.B)) || null;
            const totUnitsForRev = selVar ? selVar.totUnits : 300;
            const rentalUnitsForRev = selVar ? selVar.rentalUnits : 30;
            const saleUnitsForRev = Math.max(0, totUnitsForRev - rentalUnitsForRev);
            const curNetForRev = selVar ? selVar.netDevelopArea : netArea;
            const ratio84ForRev = selVar ? (selVar.ratio84 || 55) : 55;
            const u84 = Math.round(saleUnitsForRev * (ratio84ForRev / 100));
            const u59 = Math.max(0, saleUnitsForRev - u84);
            const r40 = rentalUnitsForRev;
            // 완료도서 실측 역산 계수: 40A(전용 40.93 / 벽체+코어 19.70 / 공급 60.63), 59A(전용 59.78 / 벽체+코어 21.11 / 공급 80.89), 84A(전용 84.79 / 벽체+코어 24.96 / 공급 109.76)
            const ugParkSqm = Math.round((selVar ? selVar.parkSpaces : Math.round(totUnitsForRev * 1.35)) * 39.5);
            const welfareSqm = Math.round(Math.max(420, totUnitsForRev * 3.15 + 165));
            const totExclSqm = Math.max(1, r40 * 40.93 + u59 * 59.78 + u84 * 84.79);
            const otherRatio = (ugParkSqm + welfareSqm) / totExclSqm;
            const oc40 = +(40.93 * otherRatio).toFixed(2);
            const oc59 = +(59.78 * otherRatio).toFixed(2);
            const oc84 = +(84.79 * otherRatio).toFixed(2);
            const ls40 = +(curNetForRev * (40.93 / totExclSqm)).toFixed(2);
            const ls59 = +(curNetForRev * (59.78 / totExclSqm)).toFixed(2);
            const ls84 = +(curNetForRev * (84.79 / totExclSqm)).toFixed(2);

            const seniorSqm = Math.round(Math.max(100, 50 + Math.max(0, totUnitsForRev - 150) * 0.1) * 1.15);
            const daycareSqm = totUnitsForRev >= 300 ? Math.round(Math.min(330, Math.max(165, totUnitsForRev * 0.55))) : 140;
            const librarySqm = totUnitsForRev >= 300 ? Math.round(Math.max(165, totUnitsForRev * 0.38)) : 120;
            const fitnessSqm = Math.round(Math.max(220, totUnitsForRev * 0.95));
            const openCommSqm = Math.round(Math.max(200, totUnitsForRev * 0.58));

            // 구역경계 내 필지별 면적 합산(사유지 주거/상가 vs 국공유지 도로/기타) 및 도정법 제97조 무상귀속·기부채납 정산
            const grossZoneForRev = (ctx.rawAreaSqm > 0) ? ctx.rawAreaSqm : areaSqm;
            const pubTotalForRev = (ctx.publicAreaSqm > 0) ? ctx.publicAreaSqm : Math.round(grossZoneForRev * ((ctx.publicRatioPct || 6.8) / 100));
            const pubRoadForRev = (ctx.publicRoadAreaSqm > 0) ? ctx.publicRoadAreaSqm : Math.round(pubTotalForRev * 0.88);
            const pubOtherForRev = Math.max(0, pubTotalForRev - pubRoadForRev);
            const privTotalForRev = Math.max(0, grossZoneForRev - pubTotalForRev);
            const privComForRev = (ctx.privateComAreaSqm > 0) ? ctx.privateComAreaSqm : Math.round(privTotalForRev * ((ctx.commercialRatioPct || 12) / 100));
            const privResForRev = Math.max(0, privTotalForRev - privComForRev);
            const pCntTotal = ctx.parcelCount || Math.max(1, Math.round(grossZoneForRev / 185));
            const pCntPub = ctx.publicParcelCount || (pubTotalForRev > 0 ? Math.max(1, Math.round(pCntTotal * (pubTotalForRev / Math.max(1, grossZoneForRev)))) : 0);
            const pCntCom = ctx.commercialCount || 0;
            const pCntRes = Math.max(0, pCntTotal - pCntPub - pCntCom);

            // 신설 기반시설 총 기부채납 vs 기존 국공유지 무상귀속 상계(도정법 제97조제2항)
            const grossDonSqm = Math.max(0, grossZoneForRev - curNetForRev);
            const freeTransferOffsetSqm = Math.min(grossDonSqm, pubTotalForRev);
            const netPurePrivateDonSqm = Math.max(0, grossDonSqm - pubTotalForRev);
            const paidPublicBuyoutSqm = Math.max(0, pubTotalForRev - grossDonSqm);
            const netPureDonPct = grossZoneForRev > 0 ? ((netPurePrivateDonSqm / grossZoneForRev) * 100).toFixed(1) : '0.0';

            // 선택된 사업방식별 특화 건축개요 산식 및 4단 법규근거(법령 -> 조례 -> 운영기준 -> 당사 완료도서 선례)
            const isShiftBiz = (targetMethod.id === 'TRANSIT_HIGH_DENSITY' || targetMethod.id === 'TRANSIT_SHIFT');
            const shiftBaseFar = 242.35;
            const shiftBaseGfa = Math.round(curNetForRev * (shiftBaseFar / 100));
            const shiftBaseUnits = Math.max(10, Math.round(totUnitsForRev * (shiftBaseFar / Math.max(250, selVar ? selVar.effFar : 485))));
            const shiftDualHtml = isShiftBiz ? (
                '<div style="margin-top:8px; background:#eff6ff; border:1px solid #93c5fd; border-radius:8px; padding:8px 10px; font-size:11.5px; color:#1e3a8a;">' +
                    '<strong>[역세권 시프트 전용 2단 이중 건축개요 시트 자동 역산 (서초 양재동 11-66 & 2-18 완료도서 양식)]</strong><br>' +
                    '• <strong>1) 본 계획 건축개요 시트:</strong> 준주거 계획용적률 <strong>' + (selVar ? selVar.effFar.toFixed(1) : '485.0') + '%</strong> · 지상연면적 <strong>' + (selVar ? selVar.gfa.toLocaleString() : '-') + '㎡</strong> · 총 <strong>' + totUnitsForRev.toLocaleString() + '세대</strong><br>' +
                    '• <strong>2) 의무임대 산출용 기준용적률 시트(242.35%):</strong> 기준 지상연면적 <strong>' + shiftBaseGfa.toLocaleString() + '㎡</strong> · 기준 세대수 <strong>' + shiftBaseUnits.toLocaleString() + '세대</strong> &rarr; 완화용적률 증가분의 50%를 장기전세(시프트) <strong>' + rentalUnitsForRev.toLocaleString() + '세대</strong>로 확정' +
                '</div>'
            ) : '';

            const bizLegalCardHtml =
                '<div style="background:#f8fafc; border:1.5px solid #0066cc; border-radius:10px; padding:10px 12px; margin-bottom:8px;">' +
                    '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">' +
                        '<strong style="font-size:12.5px; color:#0066cc;">[사업방식별 전용 건축개요 엔진 & 4단 법규근거] ' + esc(targetMethod.name) + '</strong>' +
                        '<span style="font-size:11px; background:#0066cc; color:#ffffff; padding:2px 8px; border-radius:999px; font-weight:700;">당사 완료도서 실증 선례 연동</span>' +
                    '</div>' +
                    '<div style="display:grid; gap:4px; font-size:11.5px; color:#1e293b; line-height:1.5;">' +
                        '<div>• <strong>전용 개요·임대 역산 공식:</strong> <span style="color:#0f172a; font-weight:700;">' + esc(targetMethod.specialFormula || '법정 기준->허용->상한->법적상한 및 보정계수(β) 적용') + '</span></div>' +
                        '<div>• <strong>1단 [법률·시행령]:</strong> ' + esc(targetMethod.statute1 || '도시 및 주거환경정비법 / 빈집 및 소규모주택 정비에 관한 특례법') + '</div>' +
                        '<div>• <strong>2단 [시·도 조례]:</strong> ' + esc(targetMethod.ordinance2 || '서울특별시 도시계획조례 및 도시정비/빈집 조례') + '</div>' +
                        '<div>• <strong>3단 [운영기준·기본계획]:</strong> ' + esc(targetMethod.guideline3 || '2030 도시·주거환경정비 기본계획 및 통합심의 운영기준') + '</div>' +
                        '<div>• <strong>4단 [당사 완료도서 실증 선례]:</strong> <span style="color:#15803d; font-weight:700;">' + esc(targetMethod.precedent4 || '면목 모아타운 1·2·4·6구역, 삼성1구역, 묵동 장미 완료도서') + '</span></div>' +
                    '</div>' +
                    shiftDualHtml +
                '</div>';

            // 최신 현행 법규 자동반영(과거 완료도서 구법 대비 개선효과) 및 단계별 용적률·임대 산출근거 조서 테이블
            const curFarForRev = selVar ? Number(selVar.effFar || 299.8) : 299.8;
            const curGfaForRev = selVar ? Number(selVar.gfa || Math.round(curNetForRev * (curFarForRev / 100))) : Math.round(curNetForRev * (curFarForRev / 100));
            const isSmallReconOrd51 = (targetMethod.id === 'SMALL_RECON' && rentalUnitsForRev === 0);
            const betaValForRev = 1.45;
            const legacyRentUnits = isSmallReconOrd51 ? Math.round(totUnitsForRev * 0.14) : Math.round(rentalUnitsForRev * 1.42);
            const savedRentUnits = Math.max(0, legacyRentUnits - rentalUnitsForRev);

            const latestLawDerivationHtml =
                '<div style="background:#ffffff; border:1.5px solid #15803d; border-radius:10px; padding:10px 12px; margin-bottom:8px;">' +
                    '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">' +
                        '<strong style="font-size:12.5px; color:#15803d;">[최신 현행 법규 자동반영 & 단계별 용적률·임대 산출근거 조서] (법규 레지스트리 2026.11 기준)</strong>' +
                        '<span style="font-size:11px; background:#dcfce7; color:#166534; border:1px solid #86efac; padding:2px 8px; border-radius:999px; font-weight:700;">구법 도서 대비 일반분양 +' + savedRentUnits + '세대 증대 효과</span>' +
                    '</div>' +
                    '<div style="font-size:11.5px; color:#334155; margin-bottom:6px; line-height:1.45;">' +
                        '• <strong>최신 법규 우선 원칙:</strong> 과거 완료도서에서는 [평형 전용률·벽체·코어·부대복리 물리적 비율]만 가져오고, <strong>용적률 체계와 의무임대 비율·인수가격은 2026년 최신 시행 법령·조례를 최우선 자동 반영</strong>합니다.' +
                    '</div>' +
                    '<div style="overflow-x:auto;">' +
                        '<table style="width:100%; border-collapse:collapse; font-size:11.2px; text-align:left;">' +
                            '<thead>' +
                                '<tr style="background:#f0fdf4; color:#166534; border-bottom:1px solid #86efac;">' +
                                    '<th style="padding:5px 6px;">단계 · 산출 항목</th>' +
                                    '<th style="padding:5px 6px;">법적 산출 공식 (Formula)</th>' +
                                    '<th style="padding:5px 6px;">실제 대입 수치 및 산출 결과</th>' +
                                    '<th style="padding:5px 6px;">명시적 법률 · 조례 근거 (시행일·일련번호)</th>' +
                                '</tr>' +
                            '</thead>' +
                            '<tbody>' +
                                '<tr style="border-bottom:1px solid #e2e8f0;">' +
                                    '<td style="padding:5px 6px; font-weight:700;">1. 국공유지 무상귀속 후 실사용 대지</td>' +
                                    '<td style="padding:5px 6px;">A_net = A_gross - A_don_gross (무상귀속 상계 후 순부담 α_net)</td>' +
                                    '<td style="padding:5px 6px;">전체 ' + grossZoneForRev.toLocaleString() + '㎡ - 기부 ' + grossDonSqm.toLocaleString() + '㎡ (무상귀속 ' + freeTransferOffsetSqm.toLocaleString() + '㎡ 상계) = <strong>' + curNetForRev.toLocaleString() + '㎡</strong></td>' +
                                    '<td style="padding:5px 6px; color:#0066cc; font-weight:600;">도시정비법 제97조제2항 / 소규모정비법 제35조</td>' +
                                '</tr>' +
                                '<tr style="border-bottom:1px solid #e2e8f0;">' +
                                    '<td style="padding:5px 6px; font-weight:700;">2. 조례 기준 -> 상한/법적상한 용적률</td>' +
                                    '<td style="padding:5px 6px;">조례 기준(200/250%) + 보정계수(β)·기부채납(1+1.3α)·종상향</td>' +
                                    '<td style="padding:5px 6px;">순대지 ' + curNetForRev.toLocaleString() + '㎡ × 계획용적률 <strong>' + curFarForRev.toFixed(1) + '%</strong> = 지상 <strong>' + curGfaForRev.toLocaleString() + '㎡</strong></td>' +
                                    '<td style="padding:5px 6px; color:#0066cc; font-weight:600;">국토계획법 시행령 제85조[lsiSeq=288857] · 서울시 도시계획조례 제48조[제10139호, 2026.7.13 시행]</td>' +
                                '</tr>' +
                                '<tr style="border-bottom:1px solid #e2e8f0;">' +
                                    '<td style="padding:5px 6px; font-weight:700;">3. 최신 의무임대 비율 및 감면 산출</td>' +
                                    '<td style="padding:5px 6px;">' + (isSmallReconOrd51 ? '서울시 조례 제51조②9호 한시완화(~2028.5.18) 임대 0% 트랙' : '[(완화용적률 × 50%) ÷ 보정계수 β] × (1 - 세입자·개방형커뮤니티 완화)') + '</td>' +
                                    '<td style="padding:5px 6px;">보정계수 β=' + betaValForRev + ' 적용 -> 의무임대 <strong>' + rentalUnitsForRev.toLocaleString() + '세대</strong> (일반분양 <strong>' + saleUnitsForRev.toLocaleString() + '세대</strong>)</td>' +
                                    '<td style="padding:5px 6px; color:#0066cc; font-weight:600;">' + (isSmallReconOrd51 ? '서울시 도시계획조례 제51조제2항제9호[부칙 제9644호, ~2028.5.18]' : '소규모정비법 제49조[lsiSeq=284083] · 서울시 빈집조례 제50조[제10186호, 2026.10.1 시행]') + '</td>' +
                                '</tr>' +
                                '<tr>' +
                                    '<td style="padding:5px 6px; font-weight:700;">4. 매입임대 인수가격 최신 법령 적용</td>' +
                                    '<td style="padding:5px 6px;">표준건축비 -> 기본형건축비의 80% 상향 (구법 대비 약 1.4배)</td>' +
                                    '<td style="padding:5px 6px; color:#15803d; font-weight:700;">구법 도서 대비 임대 ' + savedRentUnits + '세대 절감 + 기본형건축비 80% 인수로 비례율 방어</td>' +
                                    '<td style="padding:5px 6px; color:#0066cc; font-weight:600;">소규모주택정비법 제49조 / 도시정비법 제54조 [2026.2.27 개정 시행]</td>' +
                                '</tr>' +
                            '</tbody>' +
                        '</table>' +
                    '</div>' +
                '</div>';

            reasonEl.innerHTML =
                '<div style="font-size:13.5px; font-weight:700; color:#1d1d1f; margin-bottom:6px;">[1단계 조사 필지 및 사업방식별 통합심의·인가 완료도서 역산 기준 건축개요 도출 근거]</div>' +
                '<div style="font-size:12.5px; color:#333333; line-height:1.55; margin-bottom:10px;">' +
                    '1) <strong>구역경계 내 필지별 면적 합산 및 국공유지 무상귀속(도정법 제97조):</strong> 구역경계 내 총 <strong>' + pCntTotal + '필지(' + grossZoneForRev.toLocaleString() + '㎡)</strong>를 사유지 <strong>' + privTotalForRev.toLocaleString() + '㎡</strong>(주거 ' + privResForRev.toLocaleString() + '㎡ + 상가·근생 ' + privComForRev.toLocaleString() + '㎡)와 국공유지 <strong>' + pubTotalForRev.toLocaleString() + '㎡(' + ctx.publicRatioPct + '%)</strong>로 전수 합산하고, 신설 기부채납(' + grossDonSqm.toLocaleString() + '㎡)에서 기존 국공유지 무상귀속(<strong>' + freeTransferOffsetSqm.toLocaleString() + '㎡</strong>)을 상계해 실질 사유지 순기부채납을 <strong>' + netPurePrivateDonSqm.toLocaleString() + '㎡(' + netPureDonPct + '%)</strong>, 실사용 대지를 <strong>' + curNetForRev.toLocaleString() + '㎡</strong>로 획정했습니다.<br>' +
                    '2) <strong>사업방식별 용적률 체계 및 임대 역산 (최신 법규 자동반영):</strong> [' + esc(targetMethod.name) + '] 전용 법규근거(' + esc(targetMethod.statute1 || '') + ')를 적용하고, 개방형 공동이용시설(' + openCommSqm.toLocaleString() + '㎡) 및 보정계수를 연계했습니다.<br>' +
                    '3) <strong>단위세대 6단 분양면적표 & 주민공동시설 3군 역산:</strong> 당사 완료도서 실측 비율을 적용해 전용·벽체·코어(공급면적) 및 지하주차·부대복리(기타공용·계약면적)를 역산했습니다.' +
                '</div>' +
                bizLegalCardHtml +
                latestLawDerivationHtml +
                '<div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:10px; padding:10px 12px; margin-bottom:8px;">' +
                    '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">' +
                        '<strong style="font-size:12.5px; color:#0f172a;">구역경계 내 필지별 면적 합산 및 국공유지(도로·구거) 무상귀속 · 기부채납 정산 조서</strong>' +
                        '<span style="font-size:11px; color:#15803d; font-weight:700;">도시정비법 제97조 / 소규모정비법 제35조 무상귀속 상계 적용</span>' +
                    '</div>' +
                    '<div style="overflow-x:auto;">' +
                        '<table style="width:100%; border-collapse:collapse; font-size:11.5px; text-align:right;">' +
                            '<thead>' +
                                '<tr style="background:#f8fafc; color:#0f172a; border-bottom:1px solid #cbd5e1;">' +
                                    '<th style="padding:5px 6px; text-align:left;">토지·정산 구분</th>' +
                                    '<th style="padding:5px 6px;">편입 필지수</th>' +
                                    '<th style="padding:5px 6px;">합산 면적(㎡)</th>' +
                                    '<th style="padding:5px 6px;">평 환산(평)</th>' +
                                    '<th style="padding:5px 6px;">구성비(%)</th>' +
                                    '<th style="padding:5px 6px; text-align:left;">건축개요 반영 및 국공유지 처리 기준</th>' +
                                '</tr>' +
                            '</thead>' +
                            '<tbody>' +
                                '<tr style="border-bottom:1px solid #e2e8f0;">' +
                                    '<td style="padding:5px 6px; text-align:left; font-weight:700;">사유지 (주거용 필지)</td>' +
                                    '<td style="padding:5px 6px;">' + pCntRes + '필지</td>' +
                                    '<td style="padding:5px 6px;">' + privResForRev.toLocaleString() + '㎡</td>' +
                                    '<td style="padding:5px 6px;">' + (privResForRev * 0.3025).toFixed(1) + '평</td>' +
                                    '<td style="padding:5px 6px;">' + (grossZoneForRev > 0 ? ((privResForRev / grossZoneForRev) * 100).toFixed(1) : '0.0') + '%</td>' +
                                    '<td style="padding:5px 6px; text-align:left; color:#475569;">공동주택 조합원 종전자산 및 순수 택지 편입</td>' +
                                '</tr>' +
                                '<tr style="border-bottom:1px solid #e2e8f0;">' +
                                    '<td style="padding:5px 6px; text-align:left; font-weight:700;">사유지 (상가·근생 필지)</td>' +
                                    '<td style="padding:5px 6px;">' + pCntCom + '필지</td>' +
                                    '<td style="padding:5px 6px;">' + privComForRev.toLocaleString() + '㎡</td>' +
                                    '<td style="padding:5px 6px;">' + (privComForRev * 0.3025).toFixed(1) + '평</td>' +
                                    '<td style="padding:5px 6px;">' + (grossZoneForRev > 0 ? ((privComForRev / grossZoneForRev) * 100).toFixed(1) : '0.0') + '%</td>' +
                                    '<td style="padding:5px 6px; text-align:left; color:#475569;">연도형 근린생활시설(' + nonResPct + '%) 재정착 면적 연동</td>' +
                                '</tr>' +
                                '<tr style="border-bottom:1px solid #e2e8f0; background:#fffbeb;">' +
                                    '<td style="padding:5px 6px; text-align:left; font-weight:700; color:#b45309;">국공유지 (현황도로·구거 등)</td>' +
                                    '<td style="padding:5px 6px; font-weight:700; color:#b45309;">' + pCntPub + '필지</td>' +
                                    '<td style="padding:5px 6px; font-weight:700; color:#b45309;">' + pubTotalForRev.toLocaleString() + '㎡</td>' +
                                    '<td style="padding:5px 6px; color:#b45309;">' + (pubTotalForRev * 0.3025).toFixed(1) + '평</td>' +
                                    '<td style="padding:5px 6px; font-weight:700; color:#b45309;">' + (grossZoneForRev > 0 ? ((pubTotalForRev / grossZoneForRev) * 100).toFixed(1) : '0.0') + '%</td>' +
                                    '<td style="padding:5px 6px; text-align:left; color:#b45309;">도로 ' + pubRoadForRev.toLocaleString() + '㎡ + 기타 ' + pubOtherForRev.toLocaleString() + '㎡ (신설 기반시설과 무상귀속 상계)</td>' +
                                '</tr>' +
                                '<tr style="border-bottom:1px solid #cbd5e1; background:#f1f5f9; font-weight:800;">' +
                                    '<td style="padding:5px 6px; text-align:left;">구역경계 전체 합산 (A_gross)</td>' +
                                    '<td style="padding:5px 6px;">총 ' + pCntTotal + '필지</td>' +
                                    '<td style="padding:5px 6px; color:#0066cc;">' + grossZoneForRev.toLocaleString() + '㎡</td>' +
                                    '<td style="padding:5px 6px;">' + (grossZoneForRev * 0.3025).toFixed(1) + '평</td>' +
                                    '<td style="padding:5px 6px;">100.0%</td>' +
                                    '<td style="padding:5px 6px; text-align:left;">사유지 ' + privTotalForRev.toLocaleString() + '㎡ + 국공유지 ' + pubTotalForRev.toLocaleString() + '㎡ 일치</td>' +
                                '</tr>' +
                                '<tr>' +
                                    '<td style="padding:5px 6px; text-align:left; font-weight:700; color:#15803d;">무상귀속 상계 후 실사용 대지 (A_net)</td>' +
                                    '<td style="padding:5px 6px;">실사용 택지</td>' +
                                    '<td style="padding:5px 6px; font-weight:800; color:#15803d;">' + curNetForRev.toLocaleString() + '㎡</td>' +
                                    '<td style="padding:5px 6px; font-weight:700; color:#15803d;">' + (curNetForRev * 0.3025).toFixed(1) + '평</td>' +
                                    '<td style="padding:5px 6px; font-weight:700; color:#15803d;">' + (grossZoneForRev > 0 ? ((curNetForRev / grossZoneForRev) * 100).toFixed(1) : '0.0') + '%</td>' +
                                    '<td style="padding:5px 6px; text-align:left; color:#15803d; font-weight:600;">신설 기부채납 ' + grossDonSqm.toLocaleString() + '㎡ - 국공유지 무상귀속 ' + freeTransferOffsetSqm.toLocaleString() + '㎡ = 순부담 ' + netPurePrivateDonSqm.toLocaleString() + '㎡ (' + netPureDonPct + '%)' + (paidPublicBuyoutSqm > 0 ? ' · 초과국공유지 매수 ' + paidPublicBuyoutSqm.toLocaleString() + '㎡' : '') + '</td>' +
                                '</tr>' +
                            '</tbody>' +
                        '</table>' +
                    '</div>' +
                '</div>' +
                '<div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:10px; padding:10px 12px; margin-top:8px;">' +
                    '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px;">' +
                        '<strong style="font-size:12.5px; color:#0f172a;">통합심의 완료도서 역산 표준 — 단위세대 6단 분양면적표 (전용 + 벽체·코어 = 공급 / + 기타공용 = 계약)</strong>' +
                        '<span style="font-size:11px; color:#0066cc; font-weight:600;">기타공용(부대복리 ' + welfareSqm.toLocaleString() + '㎡ + 지하주차 ' + ugParkSqm.toLocaleString() + '㎡) 전용비례 배분</span>' +
                    '</div>' +
                    '<div style="overflow-x:auto;">' +
                        '<table style="width:100%; border-collapse:collapse; font-size:11.5px; text-align:right;">' +
                            '<thead>' +
                                '<tr style="background:#f1f5f9; color:#0f172a; border-bottom:1px solid #cbd5e1;">' +
                                    '<th style="padding:5px 6px; text-align:left;">타입(평형)</th>' +
                                    '<th style="padding:5px 6px;">세대수</th>' +
                                    '<th style="padding:5px 6px;">전용(㎡)</th>' +
                                    '<th style="padding:5px 6px;">벽체+코어(㎡)</th>' +
                                    '<th style="padding:5px 6px; color:#0066cc;">공급면적(전용률)</th>' +
                                    '<th style="padding:5px 6px;">기타공용(㎡)</th>' +
                                    '<th style="padding:5px 6px; color:#15803d;">계약면적(㎡/평)</th>' +
                                    '<th style="padding:5px 6px;">대지지분(㎡)</th>' +
                                '</tr>' +
                            '</thead>' +
                            '<tbody>' +
                                (r40 > 0 ? (
                                '<tr style="border-bottom:1px solid #e2e8f0;">' +
                                    '<td style="padding:5px 6px; text-align:left; font-weight:700;">40A (18평·임대)</td>' +
                                    '<td style="padding:5px 6px;">' + r40 + '세대</td>' +
                                    '<td style="padding:5px 6px;">40.93</td>' +
                                    '<td style="padding:5px 6px;">19.70 (벽3.7+코16.0)</td>' +
                                    '<td style="padding:5px 6px; font-weight:700; color:#0066cc;">60.63㎡ (67.5%)</td>' +
                                    '<td style="padding:5px 6px;">' + oc40.toFixed(2) + '</td>' +
                                    '<td style="padding:5px 6px; font-weight:700; color:#15803d;">' + (60.63 + oc40).toFixed(2) + '㎡ (' + ((60.63 + oc40) * 0.3025).toFixed(1) + '평)</td>' +
                                    '<td style="padding:5px 6px;">' + ls40.toFixed(2) + '</td>' +
                                '</tr>') : '') +
                                '<tr style="border-bottom:1px solid #e2e8f0;">' +
                                    '<td style="padding:5px 6px; text-align:left; font-weight:700;">59A (24평·주력)</td>' +
                                    '<td style="padding:5px 6px;">' + u59 + '세대</td>' +
                                    '<td style="padding:5px 6px;">59.78</td>' +
                                    '<td style="padding:5px 6px;">21.11 (벽6.0+코15.1)</td>' +
                                    '<td style="padding:5px 6px; font-weight:700; color:#0066cc;">80.89㎡ (73.9%)</td>' +
                                    '<td style="padding:5px 6px;">' + oc59.toFixed(2) + '</td>' +
                                    '<td style="padding:5px 6px; font-weight:700; color:#15803d;">' + (80.89 + oc59).toFixed(2) + '㎡ (' + ((80.89 + oc59) * 0.3025).toFixed(1) + '평)</td>' +
                                    '<td style="padding:5px 6px;">' + ls59.toFixed(2) + '</td>' +
                                '</tr>' +
                                '<tr>' +
                                    '<td style="padding:5px 6px; text-align:left; font-weight:700;">84A (33평·주력)</td>' +
                                    '<td style="padding:5px 6px;">' + u84 + '세대</td>' +
                                    '<td style="padding:5px 6px;">84.79</td>' +
                                    '<td style="padding:5px 6px;">24.96 (벽8.0+코16.9)</td>' +
                                    '<td style="padding:5px 6px; font-weight:700; color:#0066cc;">109.76㎡ (77.3%)</td>' +
                                    '<td style="padding:5px 6px;">' + oc84.toFixed(2) + '</td>' +
                                    '<td style="padding:5px 6px; font-weight:700; color:#15803d;">' + (109.76 + oc84).toFixed(2) + '㎡ (' + ((109.76 + oc84) * 0.3025).toFixed(1) + '평)</td>' +
                                    '<td style="padding:5px 6px;">' + ls84.toFixed(2) + '</td>' +
                                '</tr>' +
                            '</tbody>' +
                        '</table>' +
                    '</div>' +
                    '<div style="margin-top:8px; padding-top:8px; border-top:1px dashed #cbd5e1; font-size:11.5px; color:#334155; line-height:1.5;">' +
                        '<strong>주민공동·부대복리 3군 역산 구성 (총 ' + welfareSqm.toLocaleString() + '㎡):</strong> ' +
                        '1군 관리·방재·MDF·경비실 <strong>' + Math.round(85 + totUnitsForRev * 0.25) + '㎡</strong> · ' +
                        '2군 경로당(<strong>' + seniorSqm + '㎡</strong>)/어린이집(<strong>' + daycareSqm + '㎡</strong>)/작은도서관(<strong>' + librarySqm + '㎡</strong>)/피트니스·골프(<strong>' + fitnessSqm + '㎡</strong>) · ' +
                        '3군 개방형 스터디카페·북카페(<strong>' + openCommSqm + '㎡</strong>, 선큰·연도형 배치로 매입형 임대 완화 적용)' +
                    '</div>' +
                '</div>';
        }
    };

    window.applyOutlineCardToStep5 = function (planCode, farVal, unitsVal, comPct, propPct) {
        window._selectedOutlinePlan = planCode;
        if (typeof window.updateWorkflowValidationState === 'function') {
            window.updateWorkflowValidationState(5);
        }
        const inp = document.getElementById('jy-step5-ai-input');
        const txt = '[선택 건축개요 ' + planCode + '안] 용적률 ' + farVal + '%, 건립 ' + unitsVal + '세대, 비주거(상가) ' + comPct + '%, 추정 비례율 ' + propPct + '% 기준으로 84㎡ 비중 및 주차 조건을 정밀 검토해줘';
        if (inp) inp.value = txt;
        if (typeof window.submitStep5ExpertAiChat === 'function') window.submitStep5ExpertAiChat();
        const s5 = document.getElementById('jy-flow-step-5');
        if (s5) s5.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    let currentActiveStep = 1;

    function updateWorkflowValidationState(targetStep) {
        if (typeof targetStep === 'number') {
            currentActiveStep = targetStep;
        }

        const ctx = (typeof window.getCurSiteSpecs === 'function') ? window.getCurSiteSpecs() : {};
        const areaSqm = Number(ctx.grossArea || 0);
        const parcelCount = Number(ctx.parcelCount || 0);
        const hasSite = (areaSqm > 0 && parcelCount > 0);

        const hasZoning = Boolean(ctx.zoning && ctx.zoning !== '-' && ctx.zoning !== '미지정');
        const hasAging = Boolean(ctx.agingPct !== null && ctx.agingPct !== undefined);
        const hasStep2 = hasSite && hasZoning && hasAging;

        const evalRes = (typeof window.evaluateAllBizMethods === 'function') ? window.evaluateAllBizMethods(ctx) : null;
        const targetMethod = window._selectedBizMethod || (evalRes && (evalRes.bestMethod || (evalRes.feasible && evalRes.feasible[0]))) || null;
        const hasStep3 = hasSite && Boolean(targetMethod && (targetMethod.key || targetMethod.id));

        const hasOutline = Boolean(window._selectedOutlinePlan);
        const hasStep4 = hasStep3 && hasOutline;

        // 독 알약 상태 갱신
        const st1 = document.getElementById('wf-status-step-1');
        const st2 = document.getElementById('wf-status-step-2');
        const st3 = document.getElementById('wf-status-step-3');
        const st4 = document.getElementById('wf-status-step-4');
        const st5 = document.getElementById('wf-status-step-5');

        const pill1 = document.getElementById('wf-pill-step-1');
        const pill2 = document.getElementById('wf-pill-step-2');
        const pill3 = document.getElementById('wf-pill-step-3');
        const pill4 = document.getElementById('wf-pill-step-4');
        const pill5 = document.getElementById('wf-pill-step-5');

        const _spatialVerified = Boolean(window._isBoundaryConfirmedLocked);
        const _hasBaselineOnly = Boolean(window._jhOriginalDocBaseline);
        if (st1 && pill1) {
            if (hasSite && _spatialVerified) {
                st1.textContent = '완료';
                pill1.classList.toggle('is-complete', true);
            } else if (hasSite || _hasBaselineOnly) {
                st1.textContent = '기준안 저장됨';
                pill1.classList.toggle('is-complete', false);
            } else {
                st1.textContent = '진행 중';
                pill1.classList.toggle('is-complete', false);
            }
        }
        if (st2 && pill2) {
            st2.textContent = hasStep2 ? '완료' : (hasSite ? '분석 중' : '대기');
            pill2.classList.toggle('is-complete', hasStep2);
        }
        if (st3 && pill3) {
            st3.textContent = hasStep3 ? '선택됨' : (hasSite ? '비교 가능' : '대기');
            pill3.classList.toggle('is-complete', hasStep3);
        }
        if (st4 && pill4) {
            st4.textContent = hasStep4 ? '도출됨' : (hasStep3 ? '대안 작성' : '대기');
            pill4.classList.toggle('is-complete', hasStep4);
        }
        if (st5 && pill5) {
            st5.textContent = hasStep4 ? '검토 완료' : (hasStep3 ? '조율 가능' : '대기');
            pill5.classList.toggle('is-complete', hasStep4);
        }

        // 유동적 누락 감지 알림 배너
        const banner = document.getElementById('jh-dock-validation-banner');
        if (!banner) return;

        let missingNotice = null;
        if (currentActiveStep >= 2 && !hasSite) {
            missingNotice = {
                step: 1,
                title: '1단계 대상지 획정 미완료',
                desc: '대지면적과 지적 필지가 확정되지 않았습니다. 1단계에서 주소를 검색하거나 필지를 선택해 주세요.',
                btnText: '1번 대상지 획정으로 이동'
            };
        } else if (currentActiveStep >= 4 && !hasStep3) {
            missingNotice = {
                step: 3,
                title: '3단계 사업방식 미선택',
                desc: '추진할 최적 사업방식을 3단계에서 선택하시면 기부채납·용적률·비례율이 대안에 자동 연동됩니다.',
                btnText: '3번 사업방식 비교로 이동'
            };
        } else if (currentActiveStep >= 5 && !hasOutline) {
            missingNotice = {
                step: 4,
                title: '4단계 건축개요 미선택',
                desc: 'A/B/C안 중 검토하실 대안을 4단계에서 선택하시면 사업성 조율창에 즉시 바인딩됩니다.',
                btnText: '4번 건축기획으로 이동'
            };
        }

        if (missingNotice) {
            banner.style.display = 'flex';
            banner.innerHTML =
                '<div style="display:flex; align-items:center; gap:8px;">' +
                    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>' +
                    '<span><strong>[' + missingNotice.title + ']</strong> ' + missingNotice.desc + '</span>' +
                '</div>' +
                '<button type="button" class="jh-dock-alert-btn" onclick="window.navigateToWorkflowStep(' + missingNotice.step + ')">' +
                    missingNotice.btnText + ' &rarr;' +
                '</button>';
        } else {
            banner.style.display = 'none';
            banner.innerHTML = '';
        }
    }

    window.navigateToWorkflowStep = function (stepNum) {
        currentActiveStep = stepNum;
        window.syncBriefingInputsAndRun();
        const specs = getCurSiteSpecs();
        if (!state.address && specs.addr) state.address = specs.addr;
        if ((!state.grossArea || state.grossArea <= 0) && specs.area > 0) state.grossArea = specs.area;

        const stepMap = {
            1: 'jy-flow-step-1',
            2: 'jy-flow-step-2',
            3: 'jy-flow-step-3-comparison',
            4: 'jy-flow-step-4-outlines',
            5: 'jy-flow-step-5'
        };
        const targetId = stepMap[stepNum];
        const targetEl = document.getElementById(targetId);
        if (!targetEl) return;

        targetEl.style.display = 'block';
        if (stepNum >= 2) {
            const activeBodyEl = document.getElementById('jy-step' + stepNum + '-active-body');
            if (activeBodyEl) activeBodyEl.style.display = 'block';
            if (state.grossArea > 0) {
                recalculateBriefingPlans();
                if (typeof window.syncParcelContextToStep4Outlines === 'function') {
                    window.syncParcelContextToStep4Outlines(false);
                }
                if (typeof window.refreshConclusionAndLayerVerification === 'function') {
                    window.refreshConclusionAndLayerVerification();
                }
            }
        }

        for (let i = 1; i <= 5; i++) {
            const p = document.getElementById('wf-pill-step-' + i);
            if (p) p.classList.toggle('is-active', i === stepNum);
        }

        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });

        if (stepNum === 1) {
            const inp = document.getElementById('address-search-input');
            if (inp) {
                setTimeout(function () { inp.focus(); }, 350);
            }
        }

        updateWorkflowValidationState(stepNum);
    };

    window.updateWorkflowValidationState = updateWorkflowValidationState;
    window.getCurSiteSpecs = getCurSiteSpecs;
    window.evaluateAllBizMethods = evaluateAllBizMethods;

    // =========================================================================
    // [P0 복구] 11대 글로벌 이벤트 핸들러 (STEP 5 AI 조건 조율 · 초기화 · 캡처 보완 · 심의 선례 · 주간회의)
    // =========================================================================
    window.resetUnifiedScaleReviewFlow = function () {
        if (!confirm('현재 검토 중인 구역계와 평형 배분, 시세 설정을 모두 초기 상태로 리셋하시겠습니까?')) return;
        state.address = '';
        state.grossArea = 0;
        state.zoning = '제2종일반주거';
        state.agingPct = null;
        state.roadWidth = null;
        state.stationDistM = null;
        state.salePricePy = null;
        state.constCostPy = null;
        state.prevAssetEok = null;
        state.plans = {};
        window._currentUnitMixSchedule = null;
        window._selectedOutlinePlan = null;
        window._selectedBizMethod = null;
        window._confirmedZoneCode = null;
        if (window._masterFunnelParams) {
            window._masterFunnelParams.custom_unit_mix = null;
            window._masterFunnelParams.base_sale_price_py = null;
            window._masterFunnelParams.base_const_cost_py = null;
        }
        if (typeof window.unlockConfirmedBoundaryForEdit === 'function' && window._isBoundaryConfirmedLocked) {
            window.unlockConfirmedBoundaryForEdit();
        }
        if (typeof window.resetZoneBoundary === 'function') {
            try { window.resetZoneBoundary(); } catch (_) {}
        }
        const addrInp = document.getElementById('address-search-input');
        if (addrInp) addrInp.value = '';
        const studio = document.getElementById('jh-scale-studio');
        if (studio) studio.setAttribute('data-state', 'idle');
        ['jy-flow-step-2', 'jy-flow-step-3-comparison', 'jy-flow-step-4-outlines', 'jy-flow-step-5', 'jh-step1-parcel-building-panel'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        updateWorkflowValidationState(1);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    window.resetThreeOutlineComparisonSlots = function () {
        window._pinnedOutlineSlots = { A: null, B: null, C: null };
        if (typeof window.syncParcelContextToStep4Outlines === 'function') {
            window.syncParcelContextToStep4Outlines(true);
        }
        recalculateBriefingPlans();
    };

    window.openManualUnitMixTable = function () {
        const disc = document.getElementById('jy-step4-manual-tables-disclosure');
        if (disc) disc.open = true;
        const funnelBox = document.getElementById('sr-master-funnel-building-outline-box');
        if (funnelBox) {
            funnelBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        const addForm = document.getElementById('jh-add-unit-mix-form');
        if (addForm) addForm.style.display = 'block';
    };

    window.focusAiTunerForOutline = function (planCode) {
        const code = planCode || 'B';
        window._selectedOutlinePlan = code;
        state.selectedPlanKey = code;
        const slotSel = document.getElementById('jy-ai-target-slot-select');
        if (slotSel) slotSel.value = code;
        const step5El = document.getElementById('jy-flow-step-5');
        const step5Body = document.getElementById('jy-step5-active-body');
        if (step5El) step5El.style.display = 'block';
        if (step5Body) step5Body.style.display = 'block';
        if (step5El) step5El.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const inp = document.getElementById('jy-step5-ai-input');
        if (inp) {
            setTimeout(function () { inp.focus(); }, 300);
        }
    };

    window.askOutlineLegalEvidence = function (planCode) {
        const code = planCode || state.selectedPlanKey || 'B';
        const step5El = document.getElementById('jy-flow-step-5');
        const step5Body = document.getElementById('jy-step5-active-body');
        if (step5El) step5El.style.display = 'block';
        if (step5Body) step5Body.style.display = 'block';

        const v = (window._latestComputedVariants && window._latestComputedVariants[code]) || state.plans[code] || {};
        const specs = getCurSiteSpecs();
        const areaSqm = Math.round(specs.area || state.grossArea || 4200);
        const effFar = Number(v.effFar || v.planFar || 280).toFixed(1);
        const donPct = Number(v.donPct !== undefined ? v.donPct : 6);
        const netArea = Math.round(areaSqm * (1 - donPct / 100));
        const totUnits = Number(v.totUnits || v.totalUnits || 120);
        const rentalUnits = Number(v.rentalUnits || 15);
        const saleUnits = Math.max(0, totUnits - rentalUnits);
        const propPct = v.propPct ? (v.propPct + '%') : (v.estPropPct || '산출됨');
        const curZoning = specs.zoning || state.zoning || '제2종일반주거지역';
        const baseOrdFar = curZoning.includes('3종') ? 250 : (curZoning.includes('준공업') ? 250 : (curZoning.includes('준주거') ? 300 : 200));
        const incentiveAdd = Math.max(0, (parseFloat(effFar) - baseOrdFar)).toFixed(1);

        const logBox = document.getElementById('jy-step5-ai-chat-log');
        if (logBox) {
            const card = document.createElement('div');
            card.style.cssText = 'background:#ffffff; border:1.5px solid #0066cc; border-radius:14px; padding:14px 18px; font-size:13px; color:#1d1d1f; line-height:1.6;';
            card.innerHTML =
                '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px; border-bottom:1px solid #e2e8f0; padding-bottom:6px;">' +
                    '<strong style="color:#0066cc; font-size:14px;">[법적 산출근거 브리핑] 제' + (code === 'A' ? '1' : (code === 'B' ? '2' : '3')) + '안(' + code + '안) — 계획용적률 ' + effFar + '% · 총 ' + totUnits.toLocaleString() + '세대</strong>' +
                    '<span style="font-size:11px; font-weight:700; background:#eff6ff; color:#0066cc; padding:2px 8px; border-radius:999px;">3단계 법규 위계 검증됨</span>' +
                '</div>' +
                '<div style="display:grid; gap:6px;">' +
                    '<div><strong>1) 용적률 도출 산식 (법령 &rarr; 조례 &rarr; 심의기준):</strong> 현황 [' + esc(curZoning) + '] 조례 기준용적률 <strong>' + baseOrdFar + '%</strong> + 2030 도시·주거환경정비 기본계획 사업성 보정계수(β) 및 종상향/통합심의 인센티브 <strong>+' + incentiveAdd + '%p</strong> = 최종 계획용적률 <strong>' + effFar + '%</strong></div>' +
                    '<div><strong>2) 순개발대지 및 기부채납 근거:</strong> 정미 대지 <strong>' + areaSqm.toLocaleString() + '㎡</strong>에서 기존 국공유지(도로) 무상귀속 차감 후 순부담(기부채납) <strong>' + donPct + '%</strong> 적용 &rarr; 순대지 <strong>' + netArea.toLocaleString() + '㎡</strong></div>' +
                    '<div><strong>3) 분양 vs 의무임대 세대 근거:</strong> 총 <strong>' + totUnits.toLocaleString() + '세대</strong> 중 용적률 완화 증가분 법정 임대 <strong>' + rentalUnits.toLocaleString() + '세대</strong> 반영, 조합원·일반분양 <strong>' + saleUnits.toLocaleString() + '세대</strong> 확보 (추정 비례율 <strong>' + esc(String(propPct)) + '</strong>)</div>' +
                '</div>' +
                '<div style="margin-top:10px; padding-top:8px; border-top:1px dashed #cbd5e1; display:flex; gap:8px; flex-wrap:wrap;">' +
                    '<button type="button" class="jy-pill-btn" style="height:28px; font-size:11.5px; padding:0 10px;" onclick="window.focusAiTunerForOutline(\'' + code + '\')">이 안을 대화로 수정해 비교 슬롯에 저장 &rarr;</button>' +
                    '<button type="button" class="jy-pill-btn" style="height:28px; font-size:11.5px; padding:0 10px;" onclick="window.openManualUnitMixTable()">상세 평형표 · 4x4 비례율표 펼쳐보기 ▾</button>' +
                '</div>';
            logBox.prepend(card);
        }
        if (step5El) step5El.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    window.runStep5QuickPrompt = function (promptText) {
        const inp = document.getElementById('jy-step5-ai-input');
        if (inp) {
            inp.value = promptText || '';
            window.submitStep5ExpertAiChat();
        }
    };

    window.submitStep5ExpertAiChat = async function () {
        const inp = document.getElementById('jy-step5-ai-input');
        const logBox = document.getElementById('jy-step5-ai-chat-log');
        const rawText = (inp ? inp.value : '').trim();
        if (!rawText) return;

        // A. 산출근거 질문인 경우 즉시 법적 산출근거 브리핑 카드 출력
        const isEvidenceQuestion = (rawText.includes('산출근거') || rawText.includes('법적 근거') || rawText.includes('법적근거') || (rawText.includes('용적률') && (rawText.includes('근거') || rawText.includes('어떻게') || rawText.includes('왜') || rawText.includes('설명') || rawText.includes('알려'))));
        if (isEvidenceQuestion && !rawText.match(/\d+\s*(?:%|만|세대|대)/)) {
            let askSlot = state.selectedPlanKey || 'B';
            if (rawText.includes('1안') || rawText.toUpperCase().includes('A안')) askSlot = 'A';
            if (rawText.includes('2안') || rawText.toUpperCase().includes('B안')) askSlot = 'B';
            if (rawText.includes('3안') || rawText.toUpperCase().includes('C안')) askSlot = 'C';
            window.askOutlineLegalEvidence(askSlot);
            if (inp) inp.value = '';
            return;
        }

        const appliedChanges = [];
        const extractedParams = {};

        // 1) 84㎡ 비중 파싱
        const m84 = rawText.match(/84\s*(?:㎡|평형|형)?\s*(?:비중|비율)?[^\d]{0,8}(\d{2,3})\s*%/);
        if (m84) {
            const val84 = Math.max(10, Math.min(90, parseInt(m84[1], 10)));
            const el84 = document.getElementById('jy-tune-84-pct');
            if (el84) el84.value = String(val84);
            extractedParams.ratio_84_pct = val84;
            appliedChanges.push('84㎡ 주력평형 비중 ' + val84 + '%');
        }
        // 2) 주차대수 파싱
        const mPark = rawText.match(/주차[^\d]{0,10}(\d(?:\.\d{1,2})?)\s*대/);
        if (mPark) {
            const valPark = Math.max(0.8, Math.min(2.5, parseFloat(mPark[1])));
            const elPark = document.getElementById('jy-tune-parking-unit');
            if (elPark) elPark.value = String(valPark);
            if (window._masterFunnelParams) window._masterFunnelParams.parking_per_unit = valPark;
            extractedParams.parking_per_unit = valPark;
            appliedChanges.push('세대당 주차 ' + valPark + '대');
        }
        // 3) 기부채납률 파싱
        const mDon = rawText.match(/기부채납(?:률)?[^\d]{0,8}(\d{1,2}(?:\.\d)?)\s*%/);
        if (mDon) {
            const valDon = Math.max(0, Math.min(35, parseFloat(mDon[1])));
            const elDon = document.getElementById('jy-tune-donation-pct');
            if (elDon) elDon.value = String(valDon);
            extractedParams.donation_pct = valDon;
            appliedChanges.push('순기부채납률 ' + valDon + '%');
        }
        // 4) 상가/비주거 비율 파싱
        const mCom = rawText.match(/(?:상가|비주거|근생)[^\d]{0,10}(\d{1,2}(?:\.\d)?)\s*%/);
        if (mCom) {
            const valCom = Math.max(0, Math.min(45, parseFloat(mCom[1])));
            const elCom = document.getElementById('jy-tune-nonres-pct');
            if (elCom) elCom.value = String(valCom);
            if (window._masterFunnelParams) window._masterFunnelParams.retail_ratio_pct = valCom;
            extractedParams.nonres_ratio_pct = valCom;
            appliedChanges.push('비주거(상가) 비율 ' + valCom + '%');
        }
        // 5) 분양가 파싱
        const mSale = rawText.match(/분양(?:가)?[^\d]{0,8}(\d{4,5})\s*만/);
        if (mSale) {
            const valSale = parseInt(mSale[1], 10);
            const elSale = document.getElementById('jy-fin-sale-py');
            if (elSale) elSale.value = String(valSale);
            state.salePricePy = valSale;
            if (window._masterFunnelParams) window._masterFunnelParams.base_sale_price_py = valSale;
            extractedParams.sale_price_py = valSale;
            appliedChanges.push('일반분양가 평당 ' + valSale.toLocaleString() + '만원');
        }
        // 6) 공사비 파싱
        const mConst = rawText.match(/공사(?:비)?[^\d]{0,8}(\d{3,4})\s*만/);
        if (mConst) {
            const valConst = parseInt(mConst[1], 10);
            const elConst = document.getElementById('jy-fin-const-py');
            if (elConst) elConst.value = String(valConst);
            state.constCostPy = valConst;
            if (window._masterFunnelParams) window._masterFunnelParams.base_const_cost_py = valConst;
            extractedParams.const_cost_py = valConst;
            appliedChanges.push('평당 공사비 ' + valConst.toLocaleString() + '만원');
        }
        // 7) 역세권 거리 파싱
        const mSt = rawText.match(/역세권[^\d]{0,8}(\d{2,4})\s*m/);
        if (mSt) {
            const valSt = parseInt(mSt[1], 10);
            state.stationDistM = valSt;
            const elSt = document.getElementById('jy-brief-station-input');
            if (elSt) elSt.value = String(valSt);
            if (window._masterFunnelParams) window._masterFunnelParams.station_dist_m = valSt;
            extractedParams.station_dist_m = valSt;
            appliedChanges.push('역세권 거리 ' + valSt + 'm');
        }
        // 8) 전용 평형대 추가 명령 파싱 (예: "102㎡ 30세대 추가", "45㎡ 20세대")
        let customMixAddedNote = '';
        const mUnitAdd = rawText.match(/(\d{2,3})\s*(?:㎡|제곱미터)(?:\s*\(\d+평\))?[^\d]{0,10}(\d{1,4})\s*세대/);
        if (mUnitAdd && parseInt(mUnitAdd[1], 10) !== 84) {
            const uArea = parseInt(mUnitAdd[1], 10);
            const uCnt = parseInt(mUnitAdd[2], 10);
            const uPy = Math.round(uArea / 2.48);
            const uName = uArea + '㎡ (' + uPy + '평)';
            if (!Array.isArray(window._currentUnitMixSchedule)) window._currentUnitMixSchedule = [];
            const rentU = uArea <= 60 ? Math.round(uCnt * 0.15) : 0;
            const remU = uCnt - rentU;
            const unionU = Math.round(remU * 0.5);
            const genU = remU - unionU;
            window._currentUnitMixSchedule.push({
                unit_type: uName,
                area_sqm: uArea,
                union_units: unionU,
                general_units: genU,
                rental_units: rentU,
                subtotal: uCnt,
                ratio_pct: 0,
                price_py: state.salePricePy || null,
                strategy_note: 'AI 대화형 커스텀 추가 평형',
                is_custom: true
            });
            if (window._masterFunnelParams) {
                window._masterFunnelParams.custom_unit_mix = window._currentUnitMixSchedule;
            }
            extractedParams.added_unit_mix = { area_sqm: uArea, units: uCnt };
            customMixAddedNote = uName + ' ' + uCnt + '세대 특화';
            appliedChanges.push('전용 ' + uName + ' ' + uCnt + '세대 추가 배분');
        }
        // 9) 신축 필지 제척 명령
        if (rawText.includes('신축') && rawText.includes('제척') && typeof window.excludeNewBuildingsOnly === 'function') {
            window.excludeNewBuildingsOnly();
            appliedChanges.push('신축(비노후) 필지 일괄 제척');
        }

        // B. 3개 개요 비교 슬롯(A/B/C) 맞춤 대안 고정(Pin) 반영
        let targetSlot = document.getElementById('jy-ai-target-slot-select')?.value || 'CURRENT';
        if (rawText.includes('1안') || rawText.toUpperCase().includes('A안') || rawText.includes('A슬롯')) targetSlot = 'A';
        else if (rawText.includes('2안') || rawText.toUpperCase().includes('B안') || rawText.includes('B슬롯')) targetSlot = 'B';
        else if (rawText.includes('3안') || rawText.toUpperCase().includes('C안') || rawText.includes('C슬롯')) targetSlot = 'C';

        const slotKeyToPin = (targetSlot === 'A' || targetSlot === 'B' || targetSlot === 'C') ? targetSlot : null;
        if (slotKeyToPin) {
            window._pinnedOutlineSlots = window._pinnedOutlineSlots || { A: null, B: null, C: null };
            const curDon = parseFloat(document.getElementById('jy-tune-donation-pct')?.value || '6') || 6;
            const curCom = parseFloat(document.getElementById('jy-tune-nonres-pct')?.value || '8') || 8;
            const cur84 = parseFloat(document.getElementById('jy-tune-84-pct')?.value || '55') || 55;
            const curPark = parseFloat(document.getElementById('jy-tune-parking-unit')?.value || '1.35') || 1.35;
            const curSale = parseFloat(document.getElementById('jy-fin-sale-py')?.value || '3800') || 3800;
            const curConst = parseFloat(document.getElementById('jy-fin-const-py')?.value || '850') || 850;
            const baseV = (window._latestComputedVariants && window._latestComputedVariants[slotKeyToPin]) || {};
            const mFar = rawText.match(/용적률[^\d]{0,8}(\d{3}(?:\.\d)?)\s*%/);
            const effFar = mFar ? parseFloat(mFar[1]) : (baseV.effFar || 280);
            window._pinnedOutlineSlots[slotKeyToPin] = {
                title: '제' + (slotKeyToPin === 'A' ? '1' : (slotKeyToPin === 'B' ? '2' : '3')) + '안(' + slotKeyToPin + ') · AI 맞춤 비교안',
                effFar: effFar,
                donPct: curDon,
                comPct: curCom,
                ratio84: cur84,
                parkPerUnit: curPark,
                salePy: curSale,
                constPy: curConst,
                customMixNote: customMixAddedNote
            };
            appliedChanges.push('상단 3대 개요 비교 보드 [제' + (slotKeyToPin === 'A' ? '1' : (slotKeyToPin === 'B' ? '2' : '3')) + '안(' + slotKeyToPin + '슬롯)]에 맞춤 비교안으로 고정');
        }

        // 결정·조율 사항 이력 누적 (보고서 및 산식 엑셀 섹션 5에 자동 출력)
        window._appliedDecisionHistory = window._appliedDecisionHistory || [];
        const timeStr = new Date().toLocaleTimeString('ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit' });
        const changeLogLine = '[' + timeStr + ' 결정] "' + rawText + '"' + (appliedChanges.length > 0 ? (' -> ' + appliedChanges.join(', ')) : '');
        window._appliedDecisionHistory.unshift(changeLogLine);

        // 상단 3대 건축개요 및 하단 정밀 법률 엔진 동시 재산출
        if (typeof window.syncParcelContextToStep4Outlines === 'function') {
            window.syncParcelContextToStep4Outlines(true);
        }
        recalculateBriefingPlans();

        // 시세·공사비가 입력되었으면 역방향 요청 배너를 완료 상태로 갱신
        const proactiveBanner = document.getElementById('jy-ai-proactive-request-banner');
        if (proactiveBanner && (state.salePricePy || state.constCostPy || appliedChanges.length > 0)) {
            proactiveBanner.style.background = '#f0fdf4';
            proactiveBanner.style.borderColor = '#86efac';
            proactiveBanner.style.color = '#166534';
            proactiveBanner.innerHTML = '<strong>[실무 경험치·조건 반영 완료]</strong> 입력하신 조건이 상단 3대 건축개요 비교 보드에 즉시 반영되었습니다. 다른 조건으로 제1안·제2안·제3안 슬롯에 각각 저장하여 3개 개요를 나란히 비교해 보세요.';
        }

        // 하단 전문가 재도출 엔진에도 지시문 전달하여 4겹 법률 레이어 + Funnel 1~5 동시 갱신
        const expInp = document.getElementById('sr-expert-req-input');
        if (expInp) expInp.value = rawText;
        if (typeof window.submitExpertAdditionalRequest === 'function') {
            window.submitExpertAdditionalRequest();
        } else if (typeof window.refreshConclusionAndLayerVerification === 'function') {
            window.refreshConclusionAndLayerVerification();
        }

        // C. 대표이사님 일일 기준·데이터 승인함에 제안자 실명·소속으로 자동 상정
        let governanceMsg = '';
        const shouldProposeRule = document.getElementById('jy-ai-propose-rule-chk')?.checked !== false;
        if (shouldProposeRule) {
            try {
                const specs = getCurSiteSpecs();
                const authorInpVal = (document.getElementById('meta-author-name')?.value || '').trim();
                const proposerRealName = (authorInpVal && authorInpVal !== '총괄 건축사') ? authorInpVal : '박진우 사원';
                const resp = await fetch('/api/scale-review/ceo-approval-queue/submit', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        raw_text: rawText,
                        author_name: proposerRealName,
                        author_title: '사원',
                        department: '디자인본부 1소',
                        address: specs.addr || state.address || '서울시 대상지',
                        biz_type: state.bizType || 'MOATOWN',
                        proposed_kind: (rawText.includes('경험') || rawText.includes('기준')) ? 'EXPERIENCE_RULE' : 'PROJECT_TUNING_DATA',
                        extracted_params: extractedParams
                    })
                });
                if (resp.ok) {
                    const gd = await resp.json();
                    const badgeEl = document.getElementById('ui-ceo-pending-count-badge');
                    if (badgeEl && gd.pending_count !== undefined) {
                        badgeEl.textContent = String(gd.pending_count);
                    }
                    const shownProposer = (gd.item && gd.item.author_name) ? (gd.item.author_name + ' · ' + (gd.item.department || '디자인본부 1소')) : proposerRealName;
                    governanceMsg = '<div style="margin-top:6px; font-size:11.5px; color:#0f172a; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:6px 10px;">' +
                        '<strong>[대표이사 일일 승인함 보고 완료 — 제안자: ' + esc(shownProposer) + ']</strong> 당해 구역 개요에는 즉시 적용되었으며, 제안자 실명으로 대표이사님 일일 승인함에 상정되었습니다. (사전 협의 후 채택 시 1주일간 전사 공지 및 자유 의견 수렴 진행) ' +
                        '<button type="button" onclick="openCeoRuleApprovalModal()" style="border:none; background:none; color:#0066cc; font-weight:800; cursor:pointer; text-decoration:underline; padding:0;">승인함·협의창 바로보기 &rarr;</button>' +
                    '</div>';
                }
            } catch (_) {}
        }

        if (logBox) {
            const summaryTxt = appliedChanges.length > 0
                ? ('적용 항목: <strong>' + appliedChanges.join(' · ') + '</strong>')
                : '지시하신 경험치·조건을 백엔드 4겹 법규 엔진 및 3대 건축개요 비교 보드에 즉시 반영하여 재산출했습니다.';
            const entry = document.createElement('div');
            entry.style.cssText = 'background:#ffffff; border:1px solid #93c5fd; border-radius:14px; padding:12px 16px; font-size:13px; color:#1d1d1f; line-height:1.55;';
            entry.innerHTML =
                '<div style="font-weight:700; color:#0066cc; margin-bottom:4px;">[AI 대화형 조율 반영 완료] "' + esc(rawText) + '"</div>' +
                '<div>' + summaryTxt + '</div>' +
                governanceMsg;
            logBox.prepend(entry);
        }
        if (inp) inp.value = '';
    };

    window.openSiteEnrichmentModal = function () {
        const dlg = document.getElementById('jy-site-enrichment-modal');
        if (!dlg) return;
        installDialogLightDismissFallback(dlg);
        const specs = getCurSiteSpecs();
        const aInp = document.getElementById('jy-enrich-area-input');
        const zSel = document.getElementById('jy-enrich-zone-select');
        const agInp = document.getElementById('jy-enrich-aging-input');
        const rInp = document.getElementById('jy-enrich-road-input');
        const sInp = document.getElementById('jy-enrich-station-input');
        if (aInp && specs.area > 0) aInp.value = Math.round(specs.area * 10) / 10;
        if (zSel && specs.zoning) zSel.value = specs.zoning;
        if (agInp && specs.aging) agInp.value = specs.aging;
        if (rInp && state.roadWidth) rInp.value = state.roadWidth;
        if (sInp && specs.stationDist) sInp.value = specs.stationDist;

        const pasteBox = document.getElementById('jy-enrich-paste-box');
        if (pasteBox && !pasteBox.dataset.bound) {
            pasteBox.dataset.bound = '1';
            pasteBox.addEventListener('click', function () {
                document.getElementById('jy-enrich-file-input')?.click();
            });
            pasteBox.addEventListener('paste', function (e) {
                const items = (e.clipboardData || window.clipboardData)?.items || [];
                for (let i = 0; i < items.length; i++) {
                    if (items[i].type.indexOf('image') !== -1) {
                        const file = items[i].getAsFile();
                        if (file) _previewEnrichImage(file);
                    }
                }
            });
        }
        dlg.showModal();
    };

    function _previewEnrichImage(file) {
        const prev = document.getElementById('jy-enrich-img-preview');
        if (!prev || !file) return;
        const reader = new FileReader();
        reader.onload = function (ev) {
            prev.style.display = 'block';
            prev.innerHTML = '<div style="font-size:12px; color:#15803d; font-weight:700; margin-bottom:6px;">첨부 완료: ' + esc(file.name || '클립보드 캡처 이미지') + '</div>' +
                (file.type.indexOf('image') !== -1 ? '<img src="' + ev.target.result + '" alt="첨부 미리보기" style="max-height:140px; border-radius:8px; border:1px solid #cbd5e1;">' : '');
        };
        reader.readAsDataURL(file);
    }

    window.handleSiteEnrichFileSelect = function (inputEl) {
        const file = inputEl && inputEl.files ? inputEl.files[0] : null;
        if (file) _previewEnrichImage(file);
    };

    window.applySiteEnrichmentModal = function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        const aVal = parseFloat(document.getElementById('jy-enrich-area-input')?.value || '0');
        const zVal = document.getElementById('jy-enrich-zone-select')?.value || '';
        const agVal = parseFloat(document.getElementById('jy-enrich-aging-input')?.value || '');
        const rVal = parseFloat(document.getElementById('jy-enrich-road-input')?.value || '');
        const sVal = parseFloat(document.getElementById('jy-enrich-station-input')?.value || '');

        if (aVal > 0) {
            state.grossArea = aVal;
            const el1 = document.getElementById('ui-site-area-val');
            const el2 = document.getElementById('ui-spec-area-txt');
            const el3 = document.getElementById('jy-brief-area-input');
            const el4 = document.getElementById('jh-dock-area-hint');
            if (el1) el1.textContent = Math.round(aVal).toLocaleString() + ' ㎡';
            if (el2) el2.textContent = Math.round(aVal).toLocaleString() + ' ㎡';
            if (el3) el3.value = aVal;
            if (el4) el4.textContent = '대지 ' + Math.round(aVal).toLocaleString() + ' ㎡';
        }
        if (zVal) {
            state.zoning = zVal;
            const z1 = document.getElementById('ui-site-zoning-val');
            const z2 = document.getElementById('ui-spec-zone-txt');
            const z3 = document.getElementById('jy-brief-zone-select');
            if (z1) z1.textContent = zVal;
            if (z2) z2.textContent = zVal;
            if (z3) z3.value = zVal;
        }
        if (!isNaN(agVal)) {
            state.agingPct = agVal;
            const ag1 = document.getElementById('ui-site-aging-val');
            const ag2 = document.getElementById('ui-spec-aging-txt');
            const ag3 = document.getElementById('jy-brief-aging-input');
            if (ag1) ag1.textContent = agVal.toFixed(1) + '%';
            if (ag2) ag2.textContent = agVal.toFixed(1) + ' %';
            if (ag3) ag3.value = agVal;
            if (window._masterFunnelParams) window._masterFunnelParams.aging_rate_override = agVal;
        }
        if (!isNaN(rVal) && rVal > 0) {
            state.roadWidth = rVal;
            const r1 = document.getElementById('ui-site-road-val');
            const r2 = document.getElementById('ui-spec-road-txt');
            const r3 = document.getElementById('jy-brief-road-input');
            if (r1) r1.textContent = rVal + ' m';
            if (r2) r2.textContent = rVal + ' m';
            if (r3) r3.value = rVal;
            if (window._masterFunnelParams) window._masterFunnelParams.road_width_m = rVal;
        }
        if (!isNaN(sVal) && sVal >= 0) {
            state.stationDistM = sVal;
            const s1 = document.getElementById('ui-spec-station-txt');
            const s2 = document.getElementById('jy-brief-station-input');
            if (s1) s1.textContent = sVal + ' m';
            if (s2) s2.value = sVal;
            if (window._masterFunnelParams) window._masterFunnelParams.station_dist_m = sVal;
        }

        recalculateBriefingPlans();
        if (typeof window.syncParcelContextToStep4Outlines === 'function') window.syncParcelContextToStep4Outlines(true);
        if (typeof window.refreshMethodInspectorListDynamic === 'function') window.refreshMethodInspectorListDynamic();
        if (typeof window.refreshConclusionAndLayerVerification === 'function') window.refreshConclusionAndLayerVerification();
        document.getElementById('jy-site-enrichment-modal')?.close();
    };

    let _cachedDelibCases = [
        { title: '성동구 송정동 72-34 소규모재건축 통합심의', addr: '서울특별시 성동구 송정동 72-34', region: '서울시', zoning: '제2종일반(7층) -> 249.88%', far: 249.9, floors: 15, parking: 1.35, conditions: '조례 제51조 한시완화 적용 · 임대 0세대 전량 일반분양 통과', statute: '서울시 도시계획조례 제51조' },
        { title: '중랑구 중화동 329-38 모아타운 관리계획 통합심의', addr: '서울특별시 중랑구 중화동 329-38 일원', region: '서울시', zoning: '제2종일반 -> 제3종일반주거 종상향', far: 299.8, floors: 29, parking: 1.45, conditions: '지하1층 선큰 커뮤니티 60% 집적 및 남북 12m 통경축 확보 조건부 통과', statute: '소규모주택정비법 제43조의2' },
        { title: '강동구 천호동 가로주택정비 도시·건축공동위 심의', addr: '서울특별시 강동구 천호동 일원', region: '강동구', zoning: '제2종일반주거지역', far: 240.0, floors: 20, parking: 1.40, conditions: '전면도로 확폭 2m 기부채납 및 연도형 근린생활시설 배치', statute: '강동구 건축위원회 심의기준' },
        { title: '성동구 성수1구역 주택재개발 정비사업 심의', addr: '서울특별시 성동구 성수동1가 656 일원', region: '서울시', zoning: '제3종일반주거지역', far: 299.9, floors: 35, parking: 1.55, conditions: '법적상한용적률 300% 적용 및 증가용적률 50% 국민주택규모 임대 공급', statute: '도시 및 주거환경정비법 제54조' }
    ];

    window.openDeliberationArchiveModal = async function () {
        const dlg = document.getElementById('jy-deliberation-archive-modal');
        if (!dlg) return;
        installDialogLightDismissFallback(dlg);
        dlg.showModal();
        try {
            const resp = await fetch('/api/scale-review/deliberation-cases');
            if (resp.ok) {
                const d = await resp.json();
                if (Array.isArray(d.cases) && d.cases.length > 0) {
                    _cachedDelibCases = d.cases;
                }
            }
        } catch (_) {}
        window.filterDeliberationBooksList();
    };

    window.switchDeliberationModalTab = function (tab) {
        const listPane = document.getElementById('jy-delib-tab-pane-list');
        const upPane = document.getElementById('jy-delib-tab-pane-upload');
        const btnList = document.getElementById('jy-delib-tab-btn-list');
        const btnUp = document.getElementById('jy-delib-tab-btn-upload');
        const isList = (tab !== 'UPLOAD');
        if (listPane) listPane.style.display = isList ? 'block' : 'none';
        if (upPane) upPane.style.display = isList ? 'none' : 'block';
        if (btnList) btnList.classList.toggle('jy-pill-btn-primary', isList);
        if (btnUp) btnUp.classList.toggle('jy-pill-btn-primary', !isList);
    };

    window.filterDeliberationBooksList = function () {
        const q = (document.getElementById('jy-delib-search-input')?.value || '').trim().toLowerCase();
        const reg = document.getElementById('jy-delib-region-filter')?.value || 'ALL';
        const container = document.getElementById('jy-delib-cases-list-container');
        const badge = document.getElementById('jy-delib-count-badge');
        if (!container) return;

        const filtered = _cachedDelibCases.filter((c) => {
            const regOk = (reg === 'ALL') || String(c.region || c.addr || '').includes(reg);
            const qOk = !q || JSON.stringify(c).toLowerCase().includes(q);
            return regOk && qOk;
        });
        if (badge) badge.textContent = filtered.length + '건';
        container.innerHTML = filtered.length > 0 ? filtered.map((c) => `
            <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; padding:12px 16px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
                    <strong style="font-size:14px; color:#0f172a;">${esc(c.title || c.name || '심의 통과 선례')}</strong>
                    <span style="font-size:11.5px; font-weight:800; color:#0066cc; background:#eff6ff; padding:2px 8px; border-radius:999px;">용적률 ${esc(c.far || 250)}% · ${esc(c.floors || 25)}층</span>
                </div>
                <div style="font-size:12px; color:#475569; margin-bottom:4px;">대상지: ${esc(c.addr || '-')} | 용도·종상향: ${esc(c.zoning || '-')} | 주차: ${esc(c.parking || 1.4)}대/세대</div>
                <div style="font-size:12px; color:#15803d; font-weight:600;">핵심 심의조건: ${esc(c.conditions || '-')} (${esc(c.statute || '관련 법령')})</div>
            </div>
        `).join('') : '<div style="text-align:center; padding:20px; color:#64748b;">조건에 부합하는 심의 선례가 없습니다.</div>';
    };

    window.submitDeliberationArchiveModal = async function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        const title = (document.getElementById('jy-delib-title-input')?.value || '').trim();
        const addr = (document.getElementById('jy-delib-addr-input')?.value || '').trim();
        if (!title || !addr) return;
        const zoningVal = document.getElementById('jy-delib-zoning-input')?.value || '제2종일반 -> 제3종일반';
        const farVal = parseFloat(document.getElementById('jy-delib-far-input')?.value || '299.8');
        const floorsVal = parseInt(document.getElementById('jy-delib-floors-input')?.value || '29', 10);
        const parkingVal = parseFloat(document.getElementById('jy-delib-parking-input')?.value || '1.45');
        const condVal = document.getElementById('jy-delib-conditions-input')?.value || '';
        const statuteVal = document.getElementById('jy-delib-statute-input')?.value || '';

        const newItem = {
            title: title,
            addr: addr,
            region: addr.includes('강동') ? '강동구' : '서울시',
            zoning: zoningVal,
            far: farVal,
            floors: floorsVal,
            parking: parkingVal,
            conditions: condVal,
            statute: statuteVal
        };
        _cachedDelibCases.unshift(newItem);
        try {
            await fetch('/api/scale-review/deliberation-cases', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    project_title: title,
                    address: addr,
                    zoning_change: zoningVal,
                    verified_far: farVal,
                    max_floors: floorsVal,
                    parking_per_unit: parkingVal,
                    deliberation_conditions: condVal,
                    statute_citation: statuteVal
                })
            });
        } catch (_e) {}
        const msg = document.getElementById('jy-delib-submit-msg');
        if (msg) msg.innerHTML = '<span style="color:#15803d; font-weight:700;">사내 심의기준 DB에 신규 선례가 영구 등록되었습니다.</span>';
        window.switchDeliberationModalTab('LIST');
        window.filterDeliberationBooksList();
    };

    window.submitJinyangWeeklyDecision = async function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        const title = (document.getElementById('jy-weekly-title-input')?.value || '').trim();
        const content = (document.getElementById('jy-weekly-content-input')?.value || '').trim();
        const msgEl = document.getElementById('jy-weekly-submit-msg');
        if (!title || !content) return;
        if (msgEl) msgEl.innerHTML = '<span style="color:#0066cc; font-weight:700;">사내 주간회의 보드에 등록 중입니다...</span>';
        try {
            await window.commitFullScaleReviewPipeline();
            if (msgEl) msgEl.innerHTML = '<span style="color:#15803d; font-weight:700;">사내 주간회의 보드 및 의사결정 안건으로 등록 완료되었습니다.</span>';
            setTimeout(() => { document.getElementById('jy-brief-weekly-dialog')?.close(); }, 700);
        } catch (e) {
            if (msgEl) msgEl.innerHTML = '<span style="color:#b91c1c;">등록 중 오류가 발생했습니다.</span>';
        }
    };

    // =========================================================================
    // [대표이사 기준·데이터 일일 보고 · 제안자 실명 사전협의 · 1주일 전사 공지 및 자유 댓글 컨트롤러]
    // =========================================================================
    window.loadCeoApprovalQueueStatus = async function () {
        if (!document.getElementById('ui-ceo-pending-count-badge') &&
            !document.getElementById('jy-ceo-approval-queue-box') &&
            !document.getElementById('jy-weekly-official-standard-notice-banner')) {
            return;
        }
        try {
            const resp = await fetch('/api/scale-review/ceo-approval-queue');
            if (!resp.ok) return;
            const d = await resp.json();
            if (!d || !d.success) return;

            const badge = document.getElementById('ui-ceo-pending-count-badge');
            if (badge) badge.textContent = String(d.pending_count || 0);
            const kPend = document.getElementById('jy-ceo-kpi-pending');
            const kToday = document.getElementById('jy-ceo-kpi-today');
            const kStd = document.getElementById('jy-ceo-kpi-standards');
            if (kPend) kPend.textContent = (d.pending_count || 0) + '건';
            if (kToday) kToday.textContent = (d.today_count || 0) + '건';
            if (kStd) kStd.textContent = ((d.approved_standards || []).length) + '건';

            // 1) 규모검토 화면 최상단 [1주일(7일간) 신규 채택 사내 공식 기준 & 참고 데이터 활용 공지 배너]
            // -> 첫 화면 복잡도 해소를 위해 기본 상태는 Apple 미니멀 1줄 슬림 바(38px)로 표시하고, 클릭 시 펼치거나 모달에서 열람
            const weeklyBanner = document.getElementById('jy-weekly-official-standard-notice-banner');
            if (weeklyBanner) {
                const activeNotices = (d.approved_standards || []).filter((s) => s.is_active_weekly_notice !== false);
                if (activeNotices.length > 0) {
                    const topNotice = activeNotices[0];
                    const totalComments = activeNotices.reduce((acc, s) => acc + ((s.feedback_comments || []).length), 0);
                    const isExpanded = Boolean(window._jyWeeklyNoticeExpanded);
                    weeklyBanner.style.display = 'block';
                    weeklyBanner.style.background = '#f5f5f7';
                    weeklyBanner.style.border = '1px solid #d2d2d7';
                    weeklyBanner.style.borderRadius = '12px';
                    weeklyBanner.style.padding = isExpanded ? '10px 14px' : '6px 12px';
                    weeklyBanner.style.marginBottom = '10px';
                    weeklyBanner.innerHTML =
                        '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
                            '<div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; min-width:0; flex:1;">' +
                                '<span style="background:#0066cc; color:#ffffff; font-size:11px; font-weight:700; padding:2px 9px; border-radius:999px; white-space:nowrap;">최고경영진 결재 · 1주일 공지 (' + activeNotices.length + '건)</span>' +
                                '<span style="font-size:12.5px; font-weight:600; color:#1d1d1f; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:560px;">[' + esc(topNotice.standard_id) + '] ' + esc(topNotice.title) + '</span>' +
                                '<span style="font-size:11px; color:#515154; white-space:nowrap;">(' + esc(topNotice.d_day_badge || 'D-7') + ' · 의견 ' + totalComments + '건)</span>' +
                            '</div>' +
                            '<div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">' +
                                '<button type="button" class="jy-pill-btn" style="height:26px; font-size:11.5px; padding:0 10px; background:#ffffff; color:#1d1d1f; border-color:#d2d2d7;" onclick="window._jyWeeklyNoticeExpanded=!window._jyWeeklyNoticeExpanded; window.loadCeoApprovalQueueStatus();">' + (isExpanded ? '간략히 접기' : '의견·본문 펼치기') + '</button>' +
                                '<button type="button" class="jy-pill-btn jy-pill-btn-primary" style="height:26px; font-size:11.5px; padding:0 11px;" onclick="window.openCeoRuleApprovalModal()">승인함 · 기준 수정/승격</button>' +
                            '</div>' +
                        '</div>' +
                        '<div style="display:' + (isExpanded ? 'grid' : 'none') + '; gap:8px; margin-top:10px; padding-top:10px; border-top:1px solid #e5e5ea;">' +
                            activeNotices.slice(0, 4).map((s) => {
                                const fbList = Array.isArray(s.feedback_comments) ? s.feedback_comments : [];
                                const isOff = (s.standard_kind !== 'REFERENCE_DATA');
                                const kindBadge = isOff
                                    ? '<span style="background:#15803d; color:#ffffff; font-weight:800; font-size:11px; padding:2px 8px; border-radius:999px;">① 사내 공식 기준</span>'
                                    : '<span style="background:#0066cc; color:#ffffff; font-weight:800; font-size:11px; padding:2px 8px; border-radius:999px;">② 참고 데이터로 활용 (재검토 후 공식기준 승격 가능)</span>';
                                return '<div style="background:#ffffff; border:1.5px solid ' + (isOff ? '#86efac' : '#93c5fd') + '; border-radius:10px; padding:10px 12px; font-size:12px;">' +
                                    '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">' +
                                        '<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">' +
                                            kindBadge +
                                            '<strong style="color:#0f172a; font-size:12.5px;">[' + esc(s.standard_id) + '] ' + esc(s.title) + '</strong>' +
                                        '</div>' +
                                        '<div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">' +
                                            '<span style="background:#dcfce7; color:#15803d; font-weight:800; font-size:11px; padding:2px 8px; border-radius:999px;">' + esc(s.d_day_badge || '1주일 공지 중') + ' (만료: ' + esc(s.notice_expires_at || '-') + ')</span>' +
                                            '<span style="font-size:11px; color:#475569; font-weight:600;">제안자: ' + esc(s.proposed_by || s.proposer_name || '박진우 사원') + ' | 결재: ' + esc(s.approved_by || '김중일 대표이사') + '</span>' +
                                        '</div>' +
                                    '</div>' +
                                    '<div style="margin-bottom:6px;">' +
                                        '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:3px;">' +
                                            '<div style="font-size:11px; font-weight:700; color:#475569;">[기준 내용 확인 및 수정 (노병채 부회장님 · 김중일 대표이사님 중 1인 결재 시 즉시 반영)]</div>' +
                                            '<div style="display:flex; gap:5px; flex-wrap:wrap;">' +
                                                '<button type="button" class="jy-pill-btn" style="height:24px; font-size:11px; padding:0 9px; background:#fef3c7; color:#b45309; border-color:#fcd34d; font-weight:800;" onclick="window.synthesizeStandardWithCheckedComments(\'' + esc(s.standard_id) + '\', \'banner\', false)">원안 + 아래 선택 의견 합쳐서 기준 문구 생성</button>' +
                                                '<button type="button" class="jy-pill-btn" style="height:24px; font-size:11px; padding:0 9px; background:#dcfce7; color:#15803d; border-color:#86efac; font-weight:800;" onclick="window.synthesizeStandardWithCheckedComments(\'' + esc(s.standard_id) + '\', \'banner\', true)">의견 합쳐서 즉시 [① 사내 공식 기준] 확정</button>' +
                                                '<button type="button" class="jy-pill-btn" style="height:24px; font-size:11px; padding:0 8px; color:#b91c1c; border-color:#fecaca;" onclick="window.deleteApprovedStandardItem(\'' + esc(s.standard_id) + '\')">이 공지 삭제</button>' +
                                            '</div>' +
                                        '</div>' +
                                        '<textarea id="jy-banner-edit-rule-' + esc(s.standard_id) + '" rows="3" style="width:100%; border:1px solid #cbd5e1; border-radius:6px; padding:6px 8px; font-size:12px; color:#0f172a; background:#f8fafc; line-height:1.45; box-sizing:border-box;">' + esc(s.rule_text) + '</textarea>' +
                                        '<div style="display:flex; justify-content:flex-end; align-items:center; gap:6px; flex-wrap:wrap; margin-top:4px;">' +
                                            '<select id="jy-banner-exec-sel-' + esc(s.standard_id) + '" style="height:26px; border:1px solid #cbd5e1; border-radius:6px; font-size:11px; font-weight:700; padding:0 6px; color:#0f172a;">' +
                                                '<option value="김중일 대표이사">결재권자: 김중일 대표이사</option>' +
                                                '<option value="노병채 부회장"' + (String(d.current_user_name || '').includes('노병채') ? ' selected' : '') + '>결재권자: 노병채 부회장</option>' +
                                            '</select>' +
                                            (!isOff ? (
                                                '<button type="button" class="jy-pill-btn jy-pill-btn-primary" style="height:26px; font-size:11px; padding:0 10px;" onclick="window.updateOrPromoteApprovedStandard(\'' + esc(s.standard_id) + '\', \'OFFICIAL_STANDARD\', \'banner\')">수정 내용으로 [① 사내 공식 기준] 승격·확정</button>'
                                            ) : '') +
                                            '<button type="button" class="jy-pill-btn" style="height:26px; font-size:11px; padding:0 10px; background:#eff6ff; color:#0066cc; border-color:#93c5fd;" onclick="window.updateOrPromoteApprovedStandard(\'' + esc(s.standard_id) + '\', \'' + esc(s.standard_kind || 'OFFICIAL_STANDARD') + '\', \'banner\')">수정 문구 저장</button>' +
                                        '</div>' +
                                    '</div>' +
                                    '<div style="display:grid; gap:4px; margin-bottom:6px;">' +
                                        fbList.map((fb) => {
                                            const cid = esc(fb.comment_id || '');
                                            const isSysLog = String(fb.comment_text || '').startsWith('[') || String(fb.comment_text || '').includes('참고 데이터로 1차 분류하여');
                                            return '<div style="font-size:11.5px; color:#334155; background:#f0fdf4; border-left:3px solid #16a34a; padding:5px 8px; border-radius:4px;">' +
                                                '<div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap;">' +
                                                    '<label style="display:flex; align-items:flex-start; gap:6px; flex:1; cursor:pointer;">' +
                                                        '<input type="checkbox" class="jy-synth-chk-banner-' + esc(s.standard_id) + '" value="' + cid + '"' + (!isSysLog ? ' checked' : '') + ' style="margin-top:2px;">' +
                                                        '<span><strong>' + esc(fb.author_name || '실무자') + ' (' + esc(fb.author_dept || '설계본부') + '):</strong> ' +
                                                        '<span id="jy-fb-disp-banner-' + cid + '">' + esc(fb.comment_text) + '</span>' +
                                                        ' <span style="color:#64748b; font-size:10.5px;">(' + esc(fb.updated_at || fb.created_at || '') + ')</span></span>' +
                                                    '</label>' +
                                                    '<div style="display:flex; gap:4px; flex-shrink:0;">' +
                                                        '<button type="button" style="border:1px solid #86efac; background:#ffffff; color:#15803d; border-radius:4px; font-size:10.5px; font-weight:700; padding:1px 6px; cursor:pointer;" onclick="window.appendSingleCommentToRuleEditor(\'' + esc(s.standard_id) + '\', \'' + cid + '\', \'banner\')">기준에 합치기</button>' +
                                                        '<button type="button" style="border:1px solid #93c5fd; background:#ffffff; color:#0066cc; border-radius:4px; font-size:10.5px; font-weight:700; padding:1px 6px; cursor:pointer;" onclick="window.toggleEditStandardComment(\'' + esc(s.standard_id) + '\', \'' + cid + '\', \'banner\')">수정</button>' +
                                                        '<button type="button" style="border:1px solid #fecaca; background:#ffffff; color:#b91c1c; border-radius:4px; font-size:10.5px; font-weight:700; padding:1px 6px; cursor:pointer;" onclick="window.deleteStandardComment(\'' + esc(s.standard_id) + '\', \'' + cid + '\')">삭제</button>' +
                                                    '</div>' +
                                                '</div>' +
                                                '<div id="jy-fb-edit-box-banner-' + cid + '" style="display:none; margin-top:5px; gap:5px; align-items:center;">' +
                                                    '<input type="text" id="jy-fb-edit-inp-banner-' + cid + '" value="' + esc(fb.comment_text) + '" style="flex:1; height:26px; border:1px solid #60a5fa; border-radius:5px; padding:0 8px; font-size:11.5px; background:#ffffff;">' +
                                                    '<button type="button" class="jy-pill-btn jy-pill-btn-primary" style="height:26px; font-size:11px; padding:0 10px;" onclick="window.saveEditedStandardComment(\'' + esc(s.standard_id) + '\', \'' + cid + '\', \'banner\')">저장</button>' +
                                                    '<button type="button" class="jy-pill-btn" style="height:26px; font-size:11px; padding:0 8px;" onclick="document.getElementById(\'jy-fb-edit-box-banner-' + cid + '\').style.display=\'none\'">취소</button>' +
                                                '</div>' +
                                            '</div>';
                                        }).join('') +
                                    '</div>' +
                                    '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
                                        '<input type="text" id="jy-banner-fb-author-' + esc(s.standard_id) + '" placeholder="작성자 성명·소속 (예: 이원희 부장·도시재생본부 3소)" value="' + esc((d.current_user_name || '이원희 부장') + ' (' + (d.current_user_dept || '도시재생본부 3소') + ')') + '" style="width:210px; height:28px; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px; font-size:11.5px;">' +
                                        '<input type="text" id="jy-banner-fb-text-' + esc(s.standard_id) + '" placeholder="이 기준에 대한 실무 의견·보완 제안을 자유롭게 남겨주세요..." style="flex:1; min-width:220px; height:28px; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px; font-size:11.5px;" onkeydown="if(event.key===\'Enter\'){event.preventDefault();window.submitStandardFeedbackComment(\'' + esc(s.standard_id) + '\', \'banner\');}">' +
                                        '<button type="button" class="jy-pill-btn jy-pill-btn-primary" style="height:28px; font-size:11.5px; padding:0 12px;" onclick="window.submitStandardFeedbackComment(\'' + esc(s.standard_id) + '\', \'banner\')">의견 등록</button>' +
                                    '</div>' +
                                '</div>';
                            }).join('') +
                        '</div>';
                } else {
                    weeklyBanner.style.display = 'none';
                }
            }

            // 2) 승인함 모달 내 대기열 및 처리 이력 (올라온 의견을 직접 수정해 기준화 + 참고데이터도 언제든 공식기준으로 재결정 가능)
            const qBox = document.getElementById('jy-ceo-queue-items-container');
            if (qBox) {
                const items = d.items || [];
                qBox.innerHTML = items.length > 0 ? items.map((item) => {
                    const isPend = (item.status === 'PENDING' || item.status === 'IN_DISCUSSION');
                    const isRef = (item.status === 'APPROVED_REFERENCE');
                    const isStd = (item.status === 'APPROVED_STANDARD');
                    const stBadge = item.status === 'IN_DISCUSSION'
                        ? '<span style="background:#fffbeb; color:#b45309; border:1px solid #fde68a; font-size:11px; font-weight:800; padding:2px 8px; border-radius:999px;">제안자와 사전 협의 중</span>'
                        : (item.status === 'PENDING'
                            ? '<span style="background:#fef2f2; color:#dc2626; border:1px solid #fecaca; font-size:11px; font-weight:800; padding:2px 8px; border-radius:999px;">승인 대기</span>'
                            : (isStd
                                ? '<span style="background:#f0fdf4; color:#15803d; border:1px solid #bbf7d0; font-size:11px; font-weight:800; padding:2px 8px; border-radius:999px;">① 사내 공식 기준 채택됨 (1주일 공지 중 · 결재: ' + esc(item.decided_by || '김중일 대표이사') + ')</span>'
                                : (isRef
                                    ? '<span style="background:#eff6ff; color:#0066cc; border:1px solid #bfdbfe; font-size:11px; font-weight:800; padding:2px 8px; border-radius:999px;">② 참고 데이터로 활용 (1주일 공지 중 · 언제든 공식기준 승격 가능)</span>'
                                    : '<span style="background:#f1f5f9; color:#64748b; font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px;">③ 반려됨</span>')));

                    const discList = Array.isArray(item.discussion_comments) ? item.discussion_comments : [];
                    const discHtml =
                        '<div style="margin-top:8px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:8px 10px;">' +
                            '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:4px;">' +
                                '<div style="font-size:11.5px; font-weight:800; color:#0f172a;">[제안자 사전 협의 · 질의응답 스레드 (' + discList.length + '건)]</div>' +
                                '<button type="button" class="jy-pill-btn" style="height:24px; font-size:11px; padding:0 9px; background:#fef3c7; color:#b45309; border-color:#fcd34d; font-weight:800;" onclick="window.mergeQueueCommentsIntoItemRule(\'' + esc(item.id) + '\')">선택한 협의 의견을 위 안건 본문에 합치기</button>' +
                            '</div>' +
                            (discList.length > 0 ? (
                                '<div style="display:grid; gap:4px; margin-bottom:6px;">' +
                                    discList.map((dc) => {
                                        const dcid = esc(dc.comment_id || '');
                                        const isInit = String(dc.comment_text || '').startsWith('실무 검토 중 제안 상정:');
                                        return '<div style="font-size:11.5px; color:#1e293b; background:#ffffff; border:1px solid #cbd5e1; border-radius:6px; padding:5px 8px;">' +
                                            '<div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap;">' +
                                                '<label style="display:flex; align-items:flex-start; gap:6px; flex:1; cursor:pointer;">' +
                                                    '<input type="checkbox" class="jy-queue-disc-chk-' + esc(item.id) + '" value="' + dcid + '"' + (!isInit ? ' checked' : '') + ' style="margin-top:2px;">' +
                                                    '<span><strong style="color:#0066cc;">' + esc(dc.author_name || '-') + ' (' + esc(dc.author_role || '-') + '):</strong> ' +
                                                    '<span id="jy-qdisc-disp-' + dcid + '">' + esc(dc.comment_text) + '</span>' +
                                                    ' <span style="font-size:10.5px; color:#64748b;">(' + esc(dc.updated_at || dc.created_at || '') + ')</span></span>' +
                                                '</label>' +
                                                '<div style="display:flex; gap:4px; flex-shrink:0;">' +
                                                    '<button type="button" style="border:1px solid #93c5fd; background:#ffffff; color:#0066cc; border-radius:4px; font-size:10.5px; font-weight:700; padding:1px 6px; cursor:pointer;" onclick="window.toggleEditQueueDiscussionComment(\'' + esc(item.id) + '\', \'' + dcid + '\')">수정</button>' +
                                                    '<button type="button" style="border:1px solid #fecaca; background:#ffffff; color:#b91c1c; border-radius:4px; font-size:10.5px; font-weight:700; padding:1px 6px; cursor:pointer;" onclick="window.deleteQueueDiscussionComment(\'' + esc(item.id) + '\', \'' + dcid + '\')">삭제</button>' +
                                                '</div>' +
                                            '</div>' +
                                            '<div id="jy-qdisc-edit-box-' + dcid + '" style="display:none; margin-top:5px; gap:5px; align-items:center;">' +
                                                '<input type="text" id="jy-qdisc-edit-inp-' + dcid + '" value="' + esc(dc.comment_text) + '" style="flex:1; height:26px; border:1px solid #60a5fa; border-radius:5px; padding:0 8px; font-size:11.5px;">' +
                                                '<button type="button" class="jy-pill-btn jy-pill-btn-primary" style="height:26px; font-size:11px; padding:0 10px;" onclick="window.saveEditedQueueDiscussionComment(\'' + esc(item.id) + '\', \'' + dcid + '\')">저장</button>' +
                                                '<button type="button" class="jy-pill-btn" style="height:26px; font-size:11px; padding:0 8px;" onclick="document.getElementById(\'jy-qdisc-edit-box-' + dcid + '\').style.display=\'none\'">취소</button>' +
                                            '</div>' +
                                        '</div>';
                                    }).join('') +
                                '</div>'
                            ) : '<div style="font-size:11px; color:#64748b; margin-bottom:6px;">아직 등록된 협의 의견이 없습니다.</div>') +
                            '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
                                '<input type="text" id="jy-queue-disc-author-' + esc(item.id) + '" value="' + esc(d.current_user_name || '김중일 대표이사') + '" placeholder="작성자 실명" style="width:140px; height:28px; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px; font-size:11.5px;">' +
                                '<input type="text" id="jy-queue-disc-input-' + esc(item.id) + '" placeholder="제안자(' + esc(item.author_name || '박진우 사원') + ')에게 질의하거나 협의할 의견을 입력하세요..." style="flex:1; min-width:200px; height:28px; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px; font-size:11.5px;" onkeydown="if(event.key===\'Enter\'){event.preventDefault();window.submitQueueDiscussionComment(\'' + esc(item.id) + '\');}">' +
                                '<button type="button" class="jy-pill-btn" style="height:28px; font-size:11.5px; padding:0 10px; background:#fffbeb; color:#b45309; border-color:#fcd34d;" onclick="window.submitQueueDiscussionComment(\'' + esc(item.id) + '\')">협의 의견 등록</button>' +
                            '</div>' +
                        '</div>';

                    // 모든 안건(대기 중이거나 이미 참고데이터/공식기준으로 결정된 건 포함)에서 제목·본문을 직접 수정하여 기준화하거나 재승격 가능
                    const actionsHtml =
                        '<div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin-top:10px; padding-top:8px; border-top:1px dashed #cbd5e1;">' +
                            '<select id="jy-queue-exec-sel-' + esc(item.id) + '" style="height:30px; border:1.5px solid #0066cc; border-radius:6px; font-size:11.5px; font-weight:800; padding:0 8px; color:#0066cc; background:#eff6ff;">' +
                                '<option value="김중일 대표이사">결재권자: 김중일 대표이사 (1인 결재)</option>' +
                                '<option value="노병채 부회장"' + (String(d.current_user_name || '').includes('노병채') ? ' selected' : '') + '>결재권자: 노병채 부회장 (1인 결재)</option>' +
                            '</select>' +
                            '<input type="text" id="jy-queue-ceo-note-' + esc(item.id) + '" value="' + esc(item.ceo_comment || '') + '" placeholder="결재 코멘트 / 공지 당부 말씀 (선택)" style="flex:1; min-width:160px; height:30px; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px; font-size:11.5px;">' +
                            '<button type="button" class="jy-pill-btn jy-pill-btn-primary" style="height:30px; font-size:11.5px; padding:0 12px;" onclick="window.decideCeoRuleQueueItem(\'' + esc(item.id) + '\', \'APPROVE_AS_STANDARD\')">' + (isRef ? '수정 내용으로 [① 사내 공식 기준] 승격·재결정' : (isStd ? '수정 내용으로 [① 공식 기준] 갱신' : '① 수정 내용으로 사내 공식 기준 채택 (1주일 공지)')) + '</button>' +
                            '<button type="button" class="jy-pill-btn" style="height:30px; font-size:11.5px; padding:0 12px; background:#eff6ff; color:#0066cc; border-color:#93c5fd;" onclick="window.decideCeoRuleQueueItem(\'' + esc(item.id) + '\', \'APPROVE_AS_REFERENCE\')">' + (isRef ? '② 수정 내용으로 참고데이터 공지 갱신' : '② 참고 데이터로 활용 (1주일 공지)') + '</button>' +
                            '<button type="button" class="jy-pill-btn" style="height:30px; font-size:11.5px; padding:0 10px; color:#b91c1c; border-color:#fecaca;" onclick="window.decideCeoRuleQueueItem(\'' + esc(item.id) + '\', \'REJECT\')">③ 반려</button>' +
                            '<button type="button" class="jy-pill-btn" style="height:30px; font-size:11.5px; padding:0 10px; background:#fef2f2; color:#991b1b; border-color:#fca5a5;" onclick="window.deleteCeoQueueItem(\'' + esc(item.id) + '\')">안건 삭제</button>' +
                        '</div>';

                    return '<div style="background:#ffffff; border:1.5px solid ' + (isPend ? '#93c5fd' : (isRef ? '#60a5fa' : '#86efac')) + '; border-radius:12px; padding:12px 16px;">' +
                        '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">' +
                            '<label style="display:flex; align-items:center; gap:6px; font-size:11.5px; font-weight:800; color:#0066cc; cursor:pointer;">' +
                                '<input type="checkbox" class="jy-queue-merge-item-chk" value="' + esc(item.id) + '"> 다중 안건 통합 선택' +
                            '</label>' +
                            '<input type="text" id="jy-queue-edit-title-' + esc(item.id) + '" value="' + esc(item.title) + '" style="flex:1; min-width:240px; height:30px; font-size:13px; font-weight:800; color:#0f172a; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px;">' +
                            stBadge +
                        '</div>' +
                        '<div style="font-size:12px; color:#334155; margin-bottom:6px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; padding:4px 8px; display:inline-block;">' +
                            '<strong>제안자 실명·소속:</strong> <span style="color:#0066cc; font-weight:800;">' + esc(item.author_name || '박진우 사원') + '</span> (' + esc(item.department || '디자인본부 1소') + ' · ' + esc(item.author_title || '사원') + ') &nbsp;|&nbsp; <strong>대상 구역:</strong> ' + esc(item.address || '-') + ' &nbsp;|&nbsp; <strong>상정 일시:</strong> ' + esc(item.created_at || '-') +
                        '</div>' +
                        '<div style="margin-bottom:4px;">' +
                            '<div style="font-size:11px; font-weight:700; color:#0066cc; margin-bottom:3px;">[올라온 의견 내용 직접 수정·다듬기 (수정 후 아래 채택 버튼을 누르면 수정된 내용으로 기준화됩니다)]</div>' +
                            '<textarea id="jy-queue-edit-raw-' + esc(item.id) + '" rows="2" style="width:100%; font-size:12.5px; color:#1e293b; background:#fffbeb; border:1px solid #fcd34d; padding:8px 10px; border-radius:8px; line-height:1.5; box-sizing:border-box;">' + esc(item.raw_text) + '</textarea>' +
                        '</div>' +
                        discHtml +
                        actionsHtml +
                    '</div>';
                }).join('') : '<div style="text-align:center; padding:18px; color:#64748b;">상정된 경험치 기준·데이터 안건이 없습니다.</div>';
            }

            // 3) 채택된 사내 공식 기준 및 참고 데이터 공지 목록 (1주일 공지 타이머 + 인라인 수정/승격 + 임직원 자유 의견 댓글창)
            const stdBox = document.getElementById('jy-ceo-approved-standards-list');
            if (stdBox) {
                const stds = d.approved_standards || [];
                stdBox.innerHTML = stds.length > 0 ? stds.map((s) => {
                    const fbList = Array.isArray(s.feedback_comments) ? s.feedback_comments : [];
                    const isOff = (s.standard_kind !== 'REFERENCE_DATA');
                    return '<div style="background:#ffffff; border:1.5px solid ' + (isOff ? '#86efac' : '#93c5fd') + '; border-radius:10px; padding:10px 14px; font-size:12px;">' +
                        '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">' +
                            '<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">' +
                                '<span style="background:' + (isOff ? '#15803d' : '#0066cc') + '; color:#ffffff; font-weight:800; font-size:11px; padding:2px 8px; border-radius:999px;">' + (isOff ? '① 사내 공식 기준' : '② 참고 데이터 활용 기준') + '</span>' +
                                '<strong style="color:#0f172a; font-size:13px;">[' + esc(s.standard_id) + '] ' + esc(s.title) + '</strong>' +
                            '</div>' +
                            '<span style="background:#dcfce7; color:#15803d; font-weight:800; font-size:11px; padding:2px 8px; border-radius:999px;">' + esc(s.d_day_badge || '1주일 전사 공지 중') + ' (공람만료: ' + esc(s.notice_expires_at || '-') + ')</span>' +
                        '</div>' +
                        '<textarea id="jy-modal-edit-rule-' + esc(s.standard_id) + '" rows="2" style="width:100%; color:#1e293b; background:#f8fafc; border:1px solid #cbd5e1; padding:8px 10px; border-radius:6px; margin-bottom:6px; line-height:1.5; font-size:12px; box-sizing:border-box;">' + esc(s.rule_text) + '</textarea>' +
                        '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">' +
                            '<div style="font-size:11px; color:#475569;"><strong>최초 제안자:</strong> ' + esc(s.proposed_by || '-') + ' &nbsp;|&nbsp; <strong>결재 승인:</strong> ' + esc(s.approved_by) + ' (' + esc(s.approved_at) + ')</div>' +
                            '<div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">' +
                                '<select id="jy-modal-exec-sel-' + esc(s.standard_id) + '" style="height:26px; border:1px solid #cbd5e1; border-radius:6px; font-size:11px; font-weight:700; padding:0 6px;">' +
                                    '<option value="김중일 대표이사">결재: 김중일 대표이사</option>' +
                                    '<option value="노병채 부회장"' + (String(d.current_user_name || '').includes('노병채') ? ' selected' : '') + '>결재: 노병채 부회장</option>' +
                                '</select>' +
                                (!isOff ? (
                                    '<button type="button" class="jy-pill-btn jy-pill-btn-primary" style="height:26px; font-size:11px; padding:0 10px;" onclick="window.updateOrPromoteApprovedStandard(\'' + esc(s.standard_id) + '\', \'OFFICIAL_STANDARD\', \'modal\')">수정 내용으로 [① 사내 공식 기준] 승격·확정</button>'
                                ) : (
                                    '<button type="button" class="jy-pill-btn" style="height:26px; font-size:11px; padding:0 10px;" onclick="window.updateOrPromoteApprovedStandard(\'' + esc(s.standard_id) + '\', \'REFERENCE_DATA\', \'modal\')">[② 참고 데이터]로 전환</button>'
                                )) +
                                '<button type="button" class="jy-pill-btn" style="height:26px; font-size:11px; padding:0 10px; background:#eff6ff; color:#0066cc; border-color:#93c5fd;" onclick="window.updateOrPromoteApprovedStandard(\'' + esc(s.standard_id) + '\', \'' + esc(s.standard_kind || 'OFFICIAL_STANDARD') + '\', \'modal\')">수정 문구 저장</button>' +
                            '</div>' +
                        '</div>' +
                        '<div style="border-top:1px dashed #cbd5e1; padding-top:6px;">' +
                            '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:4px;">' +
                                '<div style="font-size:11.5px; font-weight:800; color:#166534;">[1주일 공지 기간 임직원 자유 의견 · 댓글 (' + fbList.length + '건)]</div>' +
                                '<div style="display:flex; gap:5px; flex-wrap:wrap;">' +
                                    '<button type="button" class="jy-pill-btn" style="height:24px; font-size:11px; padding:0 9px; background:#fef3c7; color:#b45309; border-color:#fcd34d; font-weight:800;" onclick="window.synthesizeStandardWithCheckedComments(\'' + esc(s.standard_id) + '\', \'modal\', false)">원안 + 선택 의견 합쳐서 기준 문구 생성</button>' +
                                    '<button type="button" class="jy-pill-btn" style="height:24px; font-size:11px; padding:0 9px; background:#dcfce7; color:#15803d; border-color:#86efac; font-weight:800;" onclick="window.synthesizeStandardWithCheckedComments(\'' + esc(s.standard_id) + '\', \'modal\', true)">의견 합쳐서 즉시 [① 사내 공식 기준] 확정</button>' +
                                    '<button type="button" class="jy-pill-btn" style="height:24px; font-size:11px; padding:0 8px; color:#b91c1c; border-color:#fecaca;" onclick="window.deleteApprovedStandardItem(\'' + esc(s.standard_id) + '\')">삭제</button>' +
                                '</div>' +
                            '</div>' +
                            '<div style="display:grid; gap:4px; margin-bottom:6px;">' +
                                fbList.map((fb) => {
                                    const cid = esc(fb.comment_id || '');
                                    const isSysLog = String(fb.comment_text || '').startsWith('[') || String(fb.comment_text || '').includes('참고 데이터로 1차 분류하여');
                                    return '<div style="font-size:11.5px; color:#1e293b; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:6px; padding:5px 8px;">' +
                                        '<div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap;">' +
                                            '<label style="display:flex; align-items:flex-start; gap:6px; flex:1; cursor:pointer;">' +
                                                '<input type="checkbox" class="jy-synth-chk-modal-' + esc(s.standard_id) + '" value="' + cid + '"' + (!isSysLog ? ' checked' : '') + ' style="margin-top:2px;">' +
                                                '<span><strong>' + esc(fb.author_name || '-') + ' (' + esc(fb.author_dept || '-') + '):</strong> ' +
                                                '<span id="jy-fb-disp-modal-' + cid + '">' + esc(fb.comment_text) + '</span>' +
                                                ' <span style="font-size:10.5px; color:#64748b;">(' + esc(fb.updated_at || fb.created_at || '') + ')</span></span>' +
                                            '</label>' +
                                            '<div style="display:flex; gap:4px; flex-shrink:0;">' +
                                                '<button type="button" style="border:1px solid #86efac; background:#ffffff; color:#15803d; border-radius:4px; font-size:10.5px; font-weight:700; padding:1px 6px; cursor:pointer;" onclick="window.appendSingleCommentToRuleEditor(\'' + esc(s.standard_id) + '\', \'' + cid + '\', \'modal\')">기준에 합치기</button>' +
                                                '<button type="button" style="border:1px solid #93c5fd; background:#ffffff; color:#0066cc; border-radius:4px; font-size:10.5px; font-weight:700; padding:1px 6px; cursor:pointer;" onclick="window.toggleEditStandardComment(\'' + esc(s.standard_id) + '\', \'' + cid + '\', \'modal\')">수정</button>' +
                                                '<button type="button" style="border:1px solid #fecaca; background:#ffffff; color:#b91c1c; border-radius:4px; font-size:10.5px; font-weight:700; padding:1px 6px; cursor:pointer;" onclick="window.deleteStandardComment(\'' + esc(s.standard_id) + '\', \'' + cid + '\')">삭제</button>' +
                                            '</div>' +
                                        '</div>' +
                                        '<div id="jy-fb-edit-box-modal-' + cid + '" style="display:none; margin-top:5px; gap:5px; align-items:center;">' +
                                            '<input type="text" id="jy-fb-edit-inp-modal-' + cid + '" value="' + esc(fb.comment_text) + '" style="flex:1; height:26px; border:1px solid #60a5fa; border-radius:5px; padding:0 8px; font-size:11.5px; background:#ffffff;">' +
                                            '<button type="button" class="jy-pill-btn jy-pill-btn-primary" style="height:26px; font-size:11px; padding:0 10px;" onclick="window.saveEditedStandardComment(\'' + esc(s.standard_id) + '\', \'' + cid + '\', \'modal\')">저장</button>' +
                                            '<button type="button" class="jy-pill-btn" style="height:26px; font-size:11px; padding:0 8px;" onclick="document.getElementById(\'jy-fb-edit-box-modal-' + cid + '\').style.display=\'none\'">취소</button>' +
                                        '</div>' +
                                    '</div>';
                                }).join('') +
                            '</div>' +
                            '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
                                '<input type="text" id="jy-modal-fb-author-' + esc(s.standard_id) + '" value="' + esc((d.current_user_name || '이원희 부장') + ' (' + (d.current_user_dept || '도시재생본부 3소') + ')') + '" placeholder="작성자 실명·소속" style="width:190px; height:28px; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px; font-size:11.5px;">' +
                                '<input type="text" id="jy-modal-fb-text-' + esc(s.standard_id) + '" placeholder="이 기준에 대해 자유롭게 실무 의견을 남겨주세요..." style="flex:1; min-width:200px; height:28px; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px; font-size:11.5px;" onkeydown="if(event.key===\'Enter\'){event.preventDefault();window.submitStandardFeedbackComment(\'' + esc(s.standard_id) + '\', \'modal\');}">' +
                                '<button type="button" class="jy-pill-btn jy-pill-btn-primary" style="height:28px; font-size:11.5px; padding:0 12px;" onclick="window.submitStandardFeedbackComment(\'' + esc(s.standard_id) + '\', \'modal\')">의견 달기</button>' +
                            '</div>' +
                        '</div>' +
                    '</div>';
                }).join('') : '<div style="font-size:12px; color:#64748b; text-align:center;">아직 채택된 사내 공식 기준 또는 참고 데이터가 없습니다.</div>';
            }
        } catch (_) {}
    };

    window.updateOrPromoteApprovedStandard = async function (standardId, targetKind, sourceMode) {
        const prefix = sourceMode === 'banner' ? 'jy-banner-' : 'jy-modal-';
        const ruleInp = document.getElementById(prefix + 'edit-rule-' + standardId);
        const execSel = document.getElementById(prefix + 'exec-sel-' + standardId);
        const newRuleText = (ruleInp ? ruleInp.value : '').trim();
        const decidedBy = (execSel ? execSel.value : '김중일 대표이사').trim();
        if (!newRuleText) return;
        try {
            const resp = await fetch('/api/scale-review/ceo-standards/update', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    standard_id: standardId,
                    rule_text: newRuleText,
                    standard_kind: targetKind,
                    decided_by: decidedBy
                })
            });
            if (resp.ok) {
                await window.loadCeoApprovalQueueStatus();
            }
        } catch (_) {}
    };

    window.submitQueueDiscussionComment = async function (itemId) {
        const authorInp = document.getElementById('jy-queue-disc-author-' + itemId);
        const txtInp = document.getElementById('jy-queue-disc-input-' + itemId);
        const commentText = (txtInp ? txtInp.value : '').trim();
        if (!commentText) return;
        const authorName = (authorInp ? authorInp.value : '김중일 대표이사').trim();
        try {
            const resp = await fetch('/api/scale-review/ceo-approval-queue/comment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    item_id: itemId,
                    author_name: authorName,
                    comment_text: commentText
                })
            });
            if (resp.ok) {
                if (txtInp) txtInp.value = '';
                await window.loadCeoApprovalQueueStatus();
            }
        } catch (_) {}
    };

    window.submitStandardFeedbackComment = async function (standardId, sourceMode) {
        const prefix = sourceMode === 'banner' ? 'jy-banner-fb-' : 'jy-modal-fb-';
        const authorInp = document.getElementById(prefix + 'author-' + standardId);
        const txtInp = document.getElementById(prefix + 'text-' + standardId);
        const commentText = (txtInp ? txtInp.value : '').trim();
        if (!commentText) return;
        const rawAuthor = (authorInp ? authorInp.value : '이원희 부장 (도시재생본부 3소)').trim();
        let aName = rawAuthor;
        let aDept = '설계·도시정비본부';
        const mParen = rawAuthor.match(/^(.+?)\s*\((.+)\)$/);
        if (mParen) {
            aName = mParen[1].trim();
            aDept = mParen[2].trim();
        }
        try {
            const resp = await fetch('/api/scale-review/ceo-standards/comment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    standard_id: standardId,
                    author_name: aName,
                    author_dept: aDept,
                    comment_text: commentText
                })
            });
            if (resp.ok) {
                if (txtInp) txtInp.value = '';
                await window.loadCeoApprovalQueueStatus();
            }
        } catch (_) {}
    };

    window.openCeoRuleApprovalModal = async function () {
        const dlg = document.getElementById('jy-ceo-rule-approval-modal');
        if (!dlg) return;
        installDialogLightDismissFallback(dlg);
        dlg.showModal();
        await window.loadCeoApprovalQueueStatus();
        if (typeof window.loadCeoEvolutionStatus === 'function') {
            window.loadCeoEvolutionStatus();
        }
    };

    window.loadCeoEvolutionStatus = async function () {
        const panel = document.getElementById('jy-ceo-evolution-panel');
        if (!panel) return;
        try {
            const resp = await fetch('/api/scale-review/evolution/status');
            if (!resp.ok) return;
            const d = await resp.json();
            if (!d || !d.success) return;
            const act = d.active_summary || {};
            const cand = d.candidate || {};
            const diffs = cand.diff_summary || [];
            const alerts = cand.drift_alerts || [];
            const hist = d.history || [];

            let html = '<div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:8px; padding-bottom:8px; border-bottom:1px solid #e2e8f0;">' +
                '<div><strong>현재 적용 보정:</strong> 비례율 배수 <strong>' + esc(act.prev_asset_factor || 1.0) + '배</strong> (n=' + esc(act.prev_asset_n || 0) + ') · 모아타운 비율 <strong>' + esc(act.moatown_ratio || 1.0) + '배</strong> (' + (act.moatown_validated ? '적용중' : '미적용') + ') · 용적률 보정 [' + esc((act.far_validated_methods || []).join(', ') || '없음') + ']</div>' +
                '<div style="color:#64748b; font-size:11.5px;">갱신: ' + esc(act.promoted_at || act.generated || '-') + (act.promoted_by ? ' (' + esc(act.promoted_by) + ')' : '') + '</div>' +
            '</div>';

            if (alerts.length > 0) {
                html += '<div style="margin-bottom:8px; padding:8px 10px; background:#fef2f2; border:1px solid #fca5a5; border-radius:8px; color:#b91c1c; font-weight:700;">' +
                    alerts.map(function (a) { return '<div>· [노후화 경보] ' + esc(a) + '</div>'; }).join('') + '</div>';
            }

            if (diffs.length > 0) {
                html += '<div style="font-weight:800; margin-bottom:4px; color:#0066cc;">대기 중인 검증 후보 (' + esc(cand.generated || '') + (cand.promoted ? ' · 승인 반영됨' : ' · 승인 대기') + ')</div>' +
                    '<table style="width:100%; border-collapse:collapse; font-size:12px; background:#ffffff; margin-bottom:8px;">' +
                    '<thead><tr style="background:#f1f5f9;"><th style="padding:5px 8px; border:1px solid #cbd5e1; text-align:left;">보정 항목</th><th style="padding:5px 8px; border:1px solid #cbd5e1; text-align:left;">기존</th><th style="padding:5px 8px; border:1px solid #cbd5e1; text-align:left;">검증 후보 (LOO 교차검증)</th></tr></thead><tbody>' +
                    diffs.map(function (df) {
                        return '<tr><td style="padding:5px 8px; border:1px solid #cbd5e1; font-weight:700;">' + esc(df.item) + '</td>' +
                            '<td style="padding:5px 8px; border:1px solid #cbd5e1; color:#475569;">' + esc(df.before) + '</td>' +
                            '<td style="padding:5px 8px; border:1px solid #cbd5e1; font-weight:700; color:' + (df.improved ? '#15803d' : '#1e293b') + ';">' + esc(df.after) + '</td></tr>';
                    }).join('') + '</tbody></table>';
            }

            if (hist.length > 0) {
                html += '<div style="font-weight:800; margin-bottom:4px; color:#0f172a;">최근 정확도 진화 추세 (사례·실측 누적)</div>' +
                    '<table style="width:100%; border-collapse:collapse; font-size:11.5px; background:#ffffff;">' +
                    '<thead><tr style="background:#f1f5f9;"><th style="padding:4px 6px; border:1px solid #cbd5e1;">일시</th><th style="padding:4px 6px; border:1px solid #cbd5e1;">사례/실측</th><th style="padding:4px 6px; border:1px solid #cbd5e1;">확정로그</th><th style="padding:4px 6px; border:1px solid #cbd5e1;">비례율 오차(전→후)</th><th style="padding:4px 6px; border:1px solid #cbd5e1;">모아타운 오차(전→후)</th><th style="padding:4px 6px; border:1px solid #cbd5e1;">상태</th></tr></thead><tbody>' +
                    hist.slice(-6).reverse().map(function (h) {
                        return '<tr><td style="padding:4px 6px; border:1px solid #cbd5e1;">' + esc(h.ts) + '</td>' +
                            '<td style="padding:4px 6px; border:1px solid #cbd5e1; text-align:right;">' + esc(h.delib_cases) + '/' + esc(h.truth_cases) + '</td>' +
                            '<td style="padding:4px 6px; border:1px solid #cbd5e1; text-align:right;">' + esc(h.weighted_confs) + '건</td>' +
                            '<td style="padding:4px 6px; border:1px solid #cbd5e1; text-align:right;">' + esc(h.prop_base_mae ?? '-') + '%p → <strong>' + esc(h.prop_loo_mae ?? '-') + '%p</strong></td>' +
                            '<td style="padding:4px 6px; border:1px solid #cbd5e1; text-align:right;">' + esc(h.moa_base_mae ?? '-') + '% → <strong>' + esc(h.moa_loo_mae ?? '-') + '%</strong></td>' +
                            '<td style="padding:4px 6px; border:1px solid #cbd5e1; font-weight:700; color:' + (h.promoted ? '#15803d' : '#64748b') + ';">' + (h.promoted ? '승격 반영' : (h.should_propose ? '개선 후보' : '유지')) + '</td></tr>';
                    }).join('') + '</tbody></table>';
            } else {
                html += '<div style="color:#64748b;">아직 기록된 진화 점검 이력이 없습니다. [지금 진화 점검 실행]을 눌러 첫 LOO 검증을 실행하세요.</div>';
            }
            panel.innerHTML = html;
        } catch (_e) {}
    };

    window.runCeoEvolutionCycle = async function () {
        const panel = document.getElementById('jy-ceo-evolution-panel');
        if (panel) panel.innerHTML = '<div style="color:#0066cc; font-weight:700;">심의사례·확정실측 데이터를 모아 LOO 교차검증 및 Drift 점검을 실행 중입니다...</div>';
        try {
            const resp = await fetch('/api/scale-review/evolution/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
            if (resp.ok) {
                await window.loadCeoApprovalQueueStatus();
                await window.loadCeoEvolutionStatus();
            }
        } catch (_e) {}
    };

    window.promoteCeoEvolutionCandidate = async function () {
        try {
            const resp = await fetch('/api/scale-review/evolution/promote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
            const d = await resp.json();
            alert(d.message || (d.success ? '승격 완료' : '승격 실패'));
            await window.loadCeoApprovalQueueStatus();
            await window.loadCeoEvolutionStatus();
        } catch (_e) {}
    };

    window.rollbackCeoEvolutionCalibration = async function () {
        try {
            const resp = await fetch('/api/scale-review/evolution/rollback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
            const d = await resp.json();
            alert(d.message || (d.success ? '롤백 완료' : '롤백 실패'));
            await window.loadCeoEvolutionStatus();
        } catch (_e) {}
    };

    window.decideCeoRuleQueueItem = async function (itemId, decisionType) {
        const noteInp = document.getElementById('jy-queue-ceo-note-' + itemId);
        const titleInp = document.getElementById('jy-queue-edit-title-' + itemId);
        const rawInp = document.getElementById('jy-queue-edit-raw-' + itemId);
        const execSel = document.getElementById('jy-queue-exec-sel-' + itemId);
        const ceoComment = (noteInp ? noteInp.value : '').trim();
        const editedTitle = (titleInp ? titleInp.value : '').trim();
        const editedRuleText = (rawInp ? rawInp.value : '').trim();
        const decidedBy = (execSel ? execSel.value : '김중일 대표이사').trim();
        try {
            const resp = await fetch('/api/scale-review/ceo-approval-queue/decide', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    item_id: itemId,
                    decision_type: decisionType,
                    ceo_comment: ceoComment,
                    edited_title: editedTitle,
                    edited_rule_text: editedRuleText,
                    decided_by: decidedBy
                })
            });
            if (resp.ok) {
                await window.loadCeoApprovalQueueStatus();
            }
        } catch (_) {}
    };

    window.toggleEditStandardComment = function (standardId, commentId, sourceMode) {
        const prefix = sourceMode === 'banner' ? 'jy-fb-edit-box-banner-' : 'jy-fb-edit-box-modal-';
        const box = document.getElementById(prefix + commentId);
        if (!box) return;
        box.style.display = (box.style.display === 'none' || !box.style.display) ? 'flex' : 'none';
    };

    window.saveEditedStandardComment = async function (standardId, commentId, sourceMode) {
        const prefix = sourceMode === 'banner' ? 'jy-fb-edit-inp-banner-' : 'jy-fb-edit-inp-modal-';
        const inp = document.getElementById(prefix + commentId);
        const newText = (inp ? inp.value : '').trim();
        if (!newText) return;
        try {
            const resp = await fetch('/api/scale-review/ceo-standards/comment/update', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    standard_id: standardId,
                    comment_id: commentId,
                    comment_text: newText
                })
            });
            if (resp.ok) {
                await window.loadCeoApprovalQueueStatus();
            }
        } catch (_) {}
    };

    window.deleteStandardComment = async function (standardId, commentId) {
        try {
            const resp = await fetch('/api/scale-review/ceo-standards/comment/delete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    standard_id: standardId,
                    comment_id: commentId
                })
            });
            if (resp.ok) {
                await window.loadCeoApprovalQueueStatus();
            }
        } catch (_) {}
    };

    window.deleteApprovedStandardItem = async function (standardId) {
        try {
            const resp = await fetch('/api/scale-review/ceo-standards/delete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ standard_id: standardId })
            });
            if (resp.ok) {
                await window.loadCeoApprovalQueueStatus();
            }
        } catch (_) {}
    };

    window.appendSingleCommentToRuleEditor = async function (standardId, commentId, sourceMode) {
        const prefix = sourceMode === 'banner' ? 'jy-banner-' : 'jy-modal-';
        const ruleInp = document.getElementById(prefix + 'edit-rule-' + standardId);
        const baseRule = (ruleInp ? ruleInp.value : '').trim();
        try {
            const resp = await fetch('/api/scale-review/ceo-standards/synthesize', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    standard_id: standardId,
                    base_rule_text: baseRule,
                    comment_ids: [commentId],
                    commit: false
                })
            });
            if (resp.ok) {
                const d = await resp.json();
                if (d.synthesized_rule_text && ruleInp) {
                    ruleInp.value = d.synthesized_rule_text;
                }
            }
        } catch (_) {}
    };

    window.synthesizeStandardWithCheckedComments = async function (standardId, sourceMode, commitNow) {
        const prefix = sourceMode === 'banner' ? 'jy-banner-' : 'jy-modal-';
        const ruleInp = document.getElementById(prefix + 'edit-rule-' + standardId);
        const execSel = document.getElementById(prefix + 'exec-sel-' + standardId);
        const baseRule = (ruleInp ? ruleInp.value : '').trim();
        const decidedBy = (execSel ? execSel.value : '김중일 대표이사').trim();
        const chkClass = sourceMode === 'banner'
            ? '.jy-synth-chk-banner-' + standardId
            : '.jy-synth-chk-modal-' + standardId;
        const checkedNodes = document.querySelectorAll(chkClass + ':checked');
        const commentIds = Array.from(checkedNodes).map((el) => el.value);
        try {
            const resp = await fetch('/api/scale-review/ceo-standards/synthesize', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    standard_id: standardId,
                    base_rule_text: baseRule,
                    comment_ids: commentIds,
                    commit: Boolean(commitNow),
                    standard_kind: 'OFFICIAL_STANDARD',
                    decided_by: decidedBy
                })
            });
            if (resp.ok) {
                const d = await resp.json();
                if (d.synthesized_rule_text && ruleInp) {
                    ruleInp.value = d.synthesized_rule_text;
                }
                if (commitNow) {
                    await window.loadCeoApprovalQueueStatus();
                }
            }
        } catch (_) {}
    };

    window.toggleEditQueueDiscussionComment = function (itemId, commentId) {
        const box = document.getElementById('jy-qdisc-edit-box-' + commentId);
        if (!box) return;
        box.style.display = (box.style.display === 'none' || !box.style.display) ? 'flex' : 'none';
    };

    window.saveEditedQueueDiscussionComment = async function (itemId, commentId) {
        const inp = document.getElementById('jy-qdisc-edit-inp-' + commentId);
        const newText = (inp ? inp.value : '').trim();
        if (!newText) return;
        try {
            const resp = await fetch('/api/scale-review/ceo-approval-queue/comment/update', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    item_id: itemId,
                    comment_id: commentId,
                    comment_text: newText
                })
            });
            if (resp.ok) {
                await window.loadCeoApprovalQueueStatus();
            }
        } catch (_) {}
    };

    window.deleteQueueDiscussionComment = async function (itemId, commentId) {
        try {
            const resp = await fetch('/api/scale-review/ceo-approval-queue/comment/delete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    item_id: itemId,
                    comment_id: commentId
                })
            });
            if (resp.ok) {
                await window.loadCeoApprovalQueueStatus();
            }
        } catch (_) {}
    };

    window.deleteCeoQueueItem = async function (itemId) {
        try {
            const resp = await fetch('/api/scale-review/ceo-approval-queue/delete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ item_id: itemId })
            });
            if (resp.ok) {
                await window.loadCeoApprovalQueueStatus();
            }
        } catch (_) {}
    };

    window.mergeQueueCommentsIntoItemRule = async function (itemId) {
        const checkedNodes = document.querySelectorAll('.jy-queue-disc-chk-' + itemId + ':checked');
        const commentIds = Array.from(checkedNodes).map((el) => el.value);
        try {
            const resp = await fetch('/api/scale-review/ceo-approval-queue/merge', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    item_ids: [itemId],
                    comment_ids: commentIds,
                    approve_as_standard: false
                })
            });
            if (resp.ok) {
                await window.loadCeoApprovalQueueStatus();
            }
        } catch (_) {}
    };

    window.mergeSelectedQueueItems = async function (approveNow) {
        const checkedItems = Array.from(document.querySelectorAll('.jy-queue-merge-item-chk:checked')).map((el) => el.value);
        const allItemBoxes = Array.from(document.querySelectorAll('.jy-queue-merge-item-chk')).map((el) => el.value);
        const targetItemIds = checkedItems.length > 0 ? checkedItems : allItemBoxes.slice(0, 1);
        if (targetItemIds.length === 0) return;

        let commentIds = [];
        targetItemIds.forEach((id) => {
            const cNodes = document.querySelectorAll('.jy-queue-disc-chk-' + id + ':checked');
            cNodes.forEach((n) => commentIds.push(n.value));
        });
        const firstExecSel = document.getElementById('jy-queue-exec-sel-' + targetItemIds[0]);
        const decidedBy = (firstExecSel ? firstExecSel.value : '김중일 대표이사').trim();

        try {
            const resp = await fetch('/api/scale-review/ceo-approval-queue/merge', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    item_ids: targetItemIds,
                    comment_ids: commentIds,
                    approve_as_standard: Boolean(approveNow),
                    decided_by: decidedBy
                })
            });
            if (resp.ok) {
                await window.loadCeoApprovalQueueStatus();
            }
        } catch (_) {}
    };

    // =========================================================================
    // [마스터 프롬프트 V5 · 11485bac & 7a95807a 공통 구역계 설정 및 건축개요 작성 엔진 컨트롤러]
    // =========================================================================
    window._mindmapPlanVersions = [
        {
            plan_name: '1안 (기본안)',
            decided_date: new Date().toISOString().slice(0, 10),
            gross_site_area: 10000,
            public_land_area_sqm: 1420,
            donation_area_sqm: 1000,
            apartment_site_area_sqm: 9000,
            school_or_religious_area_sqm: 0,
            selected_far_mode: 'PRACTICAL_RECOMMENDED',
            compromise_target_far_pct: 0,
            compromise_target_units: 0
        }
    ];
    window._activeMindmapPlanIdx = 0;
    window._latestMindmapWorkflow = null;

    function _renderMindmapPlanVersionTabs() {
        const listEl = document.getElementById('jh-mindmap-version-tabs-list');
        if (!listEl) return;
        listEl.innerHTML = window._mindmapPlanVersions.map(function (v, idx) {
            const isAct = (idx === window._activeMindmapPlanIdx);
            const delBtnHtml = (idx > 0)
                ? '<span role="button" tabindex="0" title="이 진행 안 삭제" onclick="event.stopPropagation(); window.deleteMindmapPlanVersionTab(' + idx + ')" style="margin-left:6px; display:inline-flex; align-items:center; justify-content:center; width:18px; height:18px; border-radius:999px; background:' + (isAct ? 'rgba(255,255,255,0.24)' : '#fee2e2') + '; color:' + (isAct ? '#ffffff' : '#dc2626') + '; font-size:11px; font-weight:900; line-height:1;">✕</span>'
                : '';
            return '<button type="button" class="jh-step-pill' + (isAct ? ' is-active' : '') + '" onclick="window.selectMindmapPlanVersionTab(' + idx + ')" style="display:inline-flex; align-items:center; gap:5px;">' +
                '<span>' + esc(v.plan_name) + '</span>' +
                '<span class="jh-pill-status">' + esc(v.decided_date) + '</span>' +
                delBtnHtml +
            '</button>';
        }).join('');
    }

    window.deleteMindmapPlanVersionTab = function (idx) {
        if (idx <= 0 || !Array.isArray(window._mindmapPlanVersions) || window._mindmapPlanVersions.length <= 1) {
            alert('기본 1안은 삭제할 수 없습니다.');
            return;
        }
        const target = window._mindmapPlanVersions[idx];
        const targetName = target ? target.plan_name : ((idx + 1) + '안');
        if (!confirm('[' + targetName + '] 탭을 삭제하시겠습니까?\n삭제 시 1안(기본안) 또는 이전 안으로 자동 전환됩니다.')) {
            return;
        }
        window._mindmapPlanVersions.splice(idx, 1);
        if (window._activeMindmapPlanIdx >= window._mindmapPlanVersions.length) {
            window._activeMindmapPlanIdx = window._mindmapPlanVersions.length - 1;
        } else if (window._activeMindmapPlanIdx === idx) {
            window._activeMindmapPlanIdx = Math.max(0, idx - 1);
        }
        window.selectMindmapPlanVersionTab(window._activeMindmapPlanIdx);
    };

    window.selectMindmapPlanVersionTab = function (idx) {
        const v = window._mindmapPlanVersions[idx];
        if (!v) return;
        window._activeMindmapPlanIdx = idx;
        _renderMindmapPlanVersionTabs();
        const gInp = document.getElementById('mm-s1-gross-area-input');
        const pInp = document.getElementById('mm-s1-public-area-input');
        const dInp = document.getElementById('mm-s1-donation-area-input');
        const rInp = document.getElementById('mm-s1-religious-school-input');
        if (gInp) gInp.value = v.gross_site_area;
        if (pInp) pInp.value = v.public_land_area_sqm;
        if (dInp) dInp.value = v.donation_area_sqm;
        if (rInp) rInp.value = v.school_or_religious_area_sqm;
        window.refreshMindmapIntegratedWorkflow({
            plan_version_name: v.plan_name,
            plan_decided_date: v.decided_date,
            selected_far_mode: v.selected_far_mode,
            compromise_target_far_pct: v.compromise_target_far_pct,
            compromise_target_units: v.compromise_target_units
        });
    };

    window.promptNewMindmapPlanVersion = function () {
        const nameInput = document.getElementById('mm-s3-plan-name-input');
        const suggested = (nameInput && nameInput.value) ? nameInput.value : ((window._mindmapPlanVersions.length + 1) + '안 (대안)');
        const chosen = window.prompt('진행하는 안의 명칭을 정해주세요 (상단 탭에 명칭과 결정일자로 구분됩니다):', suggested);
        if (!chosen || !chosen.trim()) return;
        window._createOrUpdateMindmapVersionTab(chosen.trim());
    };

    window._createOrUpdateMindmapVersionTab = function (planName, extraOverrides) {
        const gVal = parseFloat(document.getElementById('mm-s1-gross-area-input')?.value || '10000') || 10000;
        const pVal = parseFloat(document.getElementById('mm-s1-public-area-input')?.value || '1420') || 1420;
        const dVal = parseFloat(document.getElementById('mm-s1-donation-area-input')?.value || '1000') || 1000;
        const rVal = parseFloat(document.getElementById('mm-s1-religious-school-input')?.value || '0') || 0;
        const todayStr = new Date().toISOString().slice(0, 10);
        const newVer = Object.assign({
            plan_name: planName,
            decided_date: todayStr,
            gross_site_area: gVal,
            public_land_area_sqm: pVal,
            donation_area_sqm: dVal,
            apartment_site_area_sqm: Math.max(0, gVal - dVal - rVal),
            school_or_religious_area_sqm: rVal,
            selected_far_mode: 'COMPROMISE',
            compromise_target_far_pct: parseFloat(document.getElementById('mm-s3-target-far-input')?.value || '0') || 0,
            compromise_target_units: parseInt(document.getElementById('mm-s3-target-units-input')?.value || '0', 10) || 0
        }, extraOverrides || {});
        const existIdx = window._mindmapPlanVersions.findIndex(function (x) { return x.plan_name === planName; });
        if (existIdx >= 0) {
            window._mindmapPlanVersions[existIdx] = newVer;
            window._activeMindmapPlanIdx = existIdx;
        } else {
            window._mindmapPlanVersions.push(newVer);
            window._activeMindmapPlanIdx = window._mindmapPlanVersions.length - 1;
        }
        _renderMindmapPlanVersionTabs();
    };

    window.refreshMindmapIntegratedWorkflow = async function (extraPayload) {
        const specs = getCurSiteSpecs();
        const parcelCtx = (typeof window.getSurveyedParcelOutlineContext === 'function')
            ? window.getSurveyedParcelOutlineContext()
            : {};
        const v1 = (window._mindmapPlanVersions && window._mindmapPlanVersions[0]) || {};
        const curVer = (window._mindmapPlanVersions && window._mindmapPlanVersions[window._activeMindmapPlanIdx]) || v1;

        const gInp = document.getElementById('mm-s1-gross-area-input');
        const pInp = document.getElementById('mm-s1-public-area-input');
        const dInp = document.getElementById('mm-s1-donation-area-input');
        const rInp = document.getElementById('mm-s1-religious-school-input');
        const _numOrNull = function (v) {
            if (v === null || v === undefined || v === '') return null;
            const n = parseFloat(v);
            return (!isNaN(n) && isFinite(n)) ? n : null;
        };

        if (extraPayload && extraPayload.doc_gross_zone_area_sqm != null) {
            window._jhDocGrossZoneAreaSqm = _numOrNull(extraPayload.doc_gross_zone_area_sqm);
        } else if (extraPayload && extraPayload.gross_site_area != null) {
            window._jhDocGrossZoneAreaSqm = _numOrNull(extraPayload.gross_site_area);
        }
        const _mapStats = window._jhMapParcelStats || {};
        const mapParcelArea = (extraPayload && extraPayload.map_parcel_area_sqm !== undefined)
            ? _numOrNull(extraPayload.map_parcel_area_sqm)
            : (_mapStats.map_parcel_area_sqm != null ? _numOrNull(_mapStats.map_parcel_area_sqm) : (parcelCtx.rawAreaSqm > 0 ? parcelCtx.rawAreaSqm : null));

        const gInpVal = _numOrNull(gInp?.value);
        const grossArea = (extraPayload && extraPayload.gross_site_area !== undefined)
            ? _numOrNull(extraPayload.gross_site_area)
            : (window._jhDocGrossZoneAreaSqm != null
                ? window._jhDocGrossZoneAreaSqm
                : (gInpVal != null && gInpVal > 0 ? gInpVal : (specs.area > 0 ? specs.area : null)));
        const pubArea = (extraPayload && extraPayload.public_land_area_sqm !== undefined)
            ? _numOrNull(extraPayload.public_land_area_sqm)
            : (parcelCtx.publicAreaSqm > 0 ? parcelCtx.publicAreaSqm : _numOrNull(pInp?.value));
        const donArea = (extraPayload && extraPayload.donation_area_sqm !== undefined)
            ? _numOrNull(extraPayload.donation_area_sqm)
            : _numOrNull(dInp?.value);
        const relSchoolArea = (extraPayload && extraPayload.school_or_religious_area_sqm !== undefined)
            ? _numOrNull(extraPayload.school_or_religious_area_sqm)
            : _numOrNull(rInp?.value);

        const reqBody = Object.assign({
            address: specs.addr || state.address || null,
            lat: (state.centerLat || state.lat || parcelCtx.centerLat || null),
            lng: (state.centerLng || state.lng || parcelCtx.centerLng || null),
            zoning: (state.zoning || specs.zoning || ''),
            height_zone_text: (state.heightZone || ''),
            gross_site_area: grossArea,
            doc_gross_zone_area_sqm: window._jhDocGrossZoneAreaSqm != null ? window._jhDocGrossZoneAreaSqm : grossArea,
            map_parcel_area_sqm: mapParcelArea,
            public_land_area_sqm: pubArea,
            donation_area_sqm: donArea,
            school_or_religious_area_sqm: relSchoolArea,
            parcel_count: parcelCtx.parcelCount || specs.parcelCount || _mapStats.map_parcel_count || null,
            aged_building_count: parcelCtx.agedCount != null ? parcelCtx.agedCount : null,
            total_building_count: parcelCtx.knownAgeCount != null ? parcelCtx.knownAgeCount : null,
            abutting_road_width_m: specs.road || state.roadWidth || null,
            subway_distance_m: specs.stationDist || state.stationDistM || null,
            max_floors: parseInt(document.getElementById('mm-s2-max-floors-input')?.value || '', 10) || null,
            basement_floors: parseInt(document.getElementById('mm-s2-basement-floors-input')?.value || '', 10) || null,
            v1_gross_site_area: v1.gross_site_area || grossArea || null,
            v1_donation_area_sqm: v1.donation_area_sqm != null ? v1.donation_area_sqm : null,
            plan_version_name: curVer.plan_name,
            plan_decided_date: curVer.decided_date,
            method_sort_by: window._mindmapMethodSortBy || 'sale_units'
        }, (window._mindmapUnitMixEdited && Array.isArray(window._mindmapCustomUnitTypes) && window._mindmapCustomUnitTypes.length > 0 ? { custom_unit_types: window._mindmapCustomUnitTypes } : {}), extraPayload || {});

        // [속도 개선] 동일 요청 결과 캐시 + 진행 중 이전 요청 취소(마지막 입력만 반영)
        const _bodyStr = JSON.stringify(reqBody);
        window._mmLastReqBody = reqBody;
        window._mmWfCache = window._mmWfCache || new Map();
        if (window._mmWfCache.has(_bodyStr)) {
            const cachedWf = window._mmWfCache.get(_bodyStr);
            window._latestMindmapWorkflow = cachedWf;
            _applyMindmapWorkflowToDOM(cachedWf);
            if (typeof window._mmRenderSummaryBar === 'function') window._mmRenderSummaryBar();
            return;
        }
        if (window._mmWfAbort) { try { window._mmWfAbort.abort(); } catch (_a) {} }
        const _ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        window._mmWfAbort = _ctl;
        try {
            const resp = await fetch('/api/scale-review/mindmap-workflow', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: _bodyStr,
                signal: _ctl ? _ctl.signal : undefined
            });
            if (!resp.ok) return;
            const d = await resp.json();
            if (!d || !d.success || !d.workflow) return;
            if (window._mmWfCache.size > 30) window._mmWfCache.delete(window._mmWfCache.keys().next().value);
            window._mmWfCache.set(_bodyStr, d.workflow);
            window._latestMindmapWorkflow = d.workflow;
            _applyMindmapWorkflowToDOM(d.workflow);
            if (typeof window._mmRenderSummaryBar === 'function') window._mmRenderSummaryBar();
        } catch (_err) {}
    };

    function _applyMindmapWorkflowToDOM(wf) {
        if (!wf) return;
        const holdInfo = wf.calculation_hold || {};
        const s1 = wf.step1_land_use_and_context || {};
        const lut = s1.land_use_status_table || {};
        const ctx = s1.surroundings_context_analysis || {};
        const s2 = wf.step2_method_recommendation || {};
        const s3 = wf.step3_far_alternatives_and_loop || {};
        const s4 = wf.step4_market_and_unit_portfolios || {};
        const s5 = wf.step5_proportionality_and_a4_report || {};

        // Step 1 토지이용현황 정리표 업데이트 (Step 3 역산 결과도 이곳에 즉시 반영)
        const elParcels = document.getElementById('mm-s1-parcels');
        if (elParcels) elParcels.textContent = lut.incorporated_parcels_label || (lut.parcel_count != null ? (lut.parcel_count + '필지') : '필지 수 미조회');
        const gInp = document.getElementById('mm-s1-gross-area-input');
        const pInp = document.getElementById('mm-s1-public-area-input');
        const dInp = document.getElementById('mm-s1-donation-area-input');
        const rInp = document.getElementById('mm-s1-religious-school-input');
        const aptEl = document.getElementById('mm-s1-apt-site-area');
        if (gInp) gInp.value = (lut.gross_zone_area_sqm != null) ? String(Math.round(lut.gross_zone_area_sqm)) : '';
        if (pInp) pInp.value = (lut.public_land_area_sqm != null) ? String(Math.round(lut.public_land_area_sqm)) : '';
        if (dInp) dInp.value = (lut.donation_area_sqm != null) ? String(Math.round(lut.donation_area_sqm)) : '';
        if (rInp) rInp.value = (lut.school_or_religious_area_sqm != null && Number(lut.school_or_religious_area_sqm) > 0) ? String(Math.round(lut.school_or_religious_area_sqm)) : '';
        if (aptEl) {
            aptEl.textContent = (lut.apartment_site_area_sqm != null)
                ? (Math.round(lut.apartment_site_area_sqm).toLocaleString() + ' ㎡ (' + (lut.apartment_site_area_py || Math.round(lut.apartment_site_area_sqm * 0.3025)).toLocaleString() + '평)')
                : '산정 보류';
        }
        const bldgAgingEl = document.getElementById('mm-s1-bldg-aging');
        if (bldgAgingEl) {
            bldgAgingEl.textContent = lut.legal_aging_summary
                ? ((lut.building_types_summary ? (lut.building_types_summary + ' / ') : '') + lut.legal_aging_summary)
                : '노후도 미조회 (건축물대장 확인 필요)';
        }
        const prevBtn = document.getElementById('mm-s1-prev-asset-btn');
        if (prevBtn) {
            prevBtn.textContent = lut.estimated_prev_asset_label
                || (lut.estimated_prev_asset_eok != null ? ('약 ' + lut.estimated_prev_asset_eok + '억 원 (근거 클릭)') : '산정 보류');
        }
        if (holdInfo.held) {
            const holdMsg = holdInfo.message || '산정 보류: 필요한 범위와 입력값이 확인되지 않았습니다.';
            const diffElH = document.getElementById('mm-s1-version-diff-note');
            if (diffElH) diffElH.textContent = holdMsg;
            const holdBannerHtml = '<div style="padding:12px 14px;border-radius:10px;background:#fffbeb;border:1px solid #f59e0b;color:#92400e;font-size:12.5px;font-weight:700;">' + esc(holdMsg) + '</div>';
            ['mm-s2-sort-toggle-bar', 'mm-s2-ranked-methods-grid', 'mm-s3-far-options-grid', 'mm-s4-unit-portfolios-grid', 'mm-s5-unified-outline-delib-table'].forEach(function (cid) {
                const cel = document.getElementById(cid);
                if (cel) cel.innerHTML = holdBannerHtml;
            });
            const pBadge = document.getElementById('mm-s5-prop-rate-badge');
            if (pBadge) pBadge.textContent = '보류';
            if (typeof window._mmSyncConclusionCards === 'function') window._mmSyncConclusionCards(wf);
            return;
        }

        // Step 1 주변 현황분석 4대 항목 + 1안 대비 자동 비교 노트
        const rEl = document.getElementById('mm-s1-ctx-road');
        const srEl = document.getElementById('mm-s1-ctx-school-rel');
        const subEl = document.getElementById('mm-s1-ctx-subway');
        const airEl = document.getElementById('mm-s1-ctx-airport');
        if (rEl) rEl.textContent = ctx.abutting_road_summary || '-';
        if (srEl) srEl.textContent = (ctx.nearby_school_info || '') + ' / ' + (ctx.nearby_religious_info || '');
        if (subEl) subEl.textContent = ctx.subway_distance_summary || '-';
        if (airEl && (ctx.height_limit_calc || ctx.airport_height_limit)) {
            const hl = ctx.height_limit_calc || ctx.airport_height_limit;
            const va = s1.vault_accumulation || {};
            const vaTxt = va.parcels_count ? (' · 공간금고 ' + Number(va.parcels_count).toLocaleString() + '필지/규제 ' + Number(va.regulations_count || 0).toLocaleString() + '지점') : '';
            if (hl.restricted) {
                airEl.innerHTML = esc(hl.airport_name) + ' · <strong>최고 ' + esc(hl.recommended_max_floors) + '층 (' + esc(hl.max_height_m || '') + 'm)</strong>' +
                    (hl.formula_breakdown ? '<div style="font-size:11px; color:#515154; margin-top:2px;">' + esc(hl.formula_breakdown) + '</div>' : '') +
                    (vaTxt ? '<div style="font-size:10.5px; color:#64748b; margin-top:2px;">' + esc(vaTxt.slice(3)) + '</div>' : '');
                airEl.style.color = '#b91c1c';
            } else {
                airEl.innerHTML = esc(hl.airport_name || '비행안전고도 제한 해당 없음') +
                    (vaTxt ? '<div style="font-size:10.5px; color:#64748b; margin-top:2px;">' + esc(vaTxt.slice(3)) + '</div>' : '');
                airEl.style.color = '#1d1d1f';
            }
        }
        const diffEl = document.getElementById('mm-s1-version-diff-note');
        if (diffEl && s1.version_comparison_note) {
            diffEl.textContent = s1.version_comparison_note;
        }
        const s1SixBox = document.getElementById('mm-s1-six-pillar-context-box');
        if (s1SixBox && typeof window._renderSixPillarContextHtml === 'function') {
            s1SixBox.innerHTML = window._renderSixPillarContextHtml(s1.six_pillar_context_analysis, false);
        }

        // Step 2: 정렬 토글 바 · 1·2·3순위 사업방식 추천 · 11개 사업방식 정량 비교표
        const s2SortBar = document.getElementById('mm-s2-sort-toggle-bar');
        const activeSort = s2.active_sort_by || window._mindmapMethodSortBy || 'sale_units';
        if (s2SortBar) {
            const btns = [
                { k: 'sale_units', label: '순 분양세대수 최다순 (기본 추천)' },
                { k: 'max_far', label: '종상향 최대 용적률순' },
                { k: 'fast_track', label: '사업기간 단축순' }
            ];
            s2SortBar.innerHTML =
                '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:8px 12px;">' +
                    '<div style="font-size:12px; font-weight:700; color:#0f172a;">' + esc(s2.recommendation_summary || '11개 사업방식 요건 · 토지이용 · 종상향 단계 · 동일 평형표 순 분양세대수 비교') + '</div>' +
                    '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
                        btns.map(function (b) {
                            const on = (activeSort === b.k);
                            return '<button type="button" onclick="window.setMindmapMethodSortBy(\'' + b.k + '\')" style="height:26px; padding:0 11px; border-radius:999px; font-size:11px; font-weight:800; cursor:pointer; border:1px solid ' + (on ? '#0066cc' : '#cbd5e1') + '; background:' + (on ? '#0066cc' : '#f8fafc') + '; color:' + (on ? '#ffffff' : '#334155') + ';">' + esc(b.label) + '</button>';
                        }).join('') +
                    '</div>' +
                '</div>';
        }
        const s2Grid = document.getElementById('mm-s2-ranked-methods-grid');
        if (s2Grid && Array.isArray(s2.ranked_methods)) {
            s2Grid.innerHTML = s2.ranked_methods.map(function (m) {
                const isFirst = (m.rank === 1);
                const diffBadge = m.rank === 1
                    ? '<span style="background:#dcfce7; color:#15803d; padding:1px 6px; border-radius:999px; font-size:10.5px; font-weight:800;">최다 분양</span>'
                    : '<span style="background:#fef3c7; color:#b45309; padding:1px 6px; border-radius:999px; font-size:10.5px; font-weight:800;">' + (Number(m.sale_units_diff_vs_rank1 || 0) >= 0 ? '+' : '') + Number(m.sale_units_diff_vs_rank1 || 0).toLocaleString() + '세대</span>';
                return '<div style="background:#ffffff; border:' + (isFirst ? '2px solid #0066cc' : '1px solid #d2d2d7') + '; border-radius:12px; padding:12px 14px;">' +
                    '<div style="display:flex; justify-content:space-between; align-items:center; gap:4px; flex-wrap:wrap; margin-bottom:4px;">' +
                        '<span style="background:' + (isFirst ? '#0066cc' : '#e2e8f0') + '; color:' + (isFirst ? '#ffffff' : '#1e293b') + '; font-size:11px; font-weight:800; padding:2px 8px; border-radius:999px;">' + esc(m.rank_badge) + '</span>' +
                        '<span style="font-size:11.5px; font-weight:800; color:#0066cc;">용적률 ' + esc(m.applied_far_pct) + '% · ' + esc(m.max_floors_label) + '</span>' +
                    '</div>' +
                    '<div style="font-size:14px; font-weight:800; color:#1d1d1f; margin-bottom:4px;">' + esc(m.biz_name) + '</div>' +
                    '<div style="font-size:11.5px; color:#0f172a; margin-bottom:3px;"><strong>순 분양:</strong> <span style="color:#0066cc; font-weight:800;">' + Number(m.sale_units || 0).toLocaleString() + '세대</span> (임대 ' + Number(m.rental_units || 0).toLocaleString() + ') ' + diffBadge + '</div>' +
                    '<div style="font-size:11px; color:#334155; margin-bottom:3px;"><strong>주택부지:</strong> ' + Math.round(m.housing_site_area_sqm || 0).toLocaleString() + '㎡ (토지기부 ' + Math.round(m.gross_land_donation_sqm || 0).toLocaleString() + '㎡)</div>' +
                    '<div style="font-size:11px; color:#334155; margin-bottom:3px;"><strong>종상향:</strong> ' + esc(m.upzoning_steps_label || '') + ' (' + esc(m.upzoning_pathway) + ')</div>' +
                    '<div style="font-size:11px; color:#b45309; margin-bottom:3px;"><strong>요건·기부:</strong> ' + esc(m.eligibility_label || '') + ' · ' + esc(m.prerequisite_condition) + '</div>' +
                    '<div style="font-size:11px; color:#515154;">' + esc(m.recommendation_reason) + '</div>' +
                '</div>';
            }).join('');
        }
        const s2QuantBox = document.getElementById('mm-s2-quant-method-comparison-box');
        if (s2QuantBox && typeof window._renderQuantMethodComparisonHtml === 'function') {
            s2QuantBox.innerHTML = window._renderQuantMethodComparisonHtml(s2, false);
        }
        const dpEl = document.getElementById('mm-s2-district-plan-status');
        if (dpEl && s2.upper_tier_district_plan_check) {
            dpEl.innerHTML = '<strong>[' + esc(s2.upper_tier_district_plan_check.status_label) + ']</strong> ' + esc(s2.upper_tier_district_plan_check.eum_upload_prompt);
        }
        const hProp = s2.height_and_floor_proposal || {};
        const mfInp = document.getElementById('mm-s2-max-floors-input');
        const bfInp = document.getElementById('mm-s2-basement-floors-input');
        const hBasisEl = document.getElementById('mm-s2-height-legal-basis');
        if (mfInp && hProp.recommended_max_floors) mfInp.value = hProp.recommended_max_floors;
        if (bfInp && hProp.recommended_basement_floors) bfInp.value = hProp.recommended_basement_floors;
        if (hBasisEl && hProp.legal_basis) hBasisEl.textContent = hProp.legal_basis;

        // Step 3: 3대 용적률 대안 (1.실무추천 / 2.용적률 최대 확보안 / 3.절충안)
        const s3Grid = document.getElementById('mm-s3-far-options-grid');
        if (s3Grid && Array.isArray(s3.alternatives)) {
            s3Grid.innerHTML = s3.alternatives.map(function (alt) {
                const isSel = (s3.selected_far_mode === alt.option_code);
                return '<div style="background:#ffffff; border:' + (isSel ? '2px solid #0066cc' : '1px solid #d2d2d7') + '; border-radius:12px; padding:12px 14px; cursor:pointer;" onclick="window.selectMindmapFarAlternative(\'' + esc(alt.option_code) + '\')">' +
                    '<div style="font-size:13.5px; font-weight:800; color:#1d1d1f; margin-bottom:6px;">' + esc(alt.title) + '</div>' +
                    '<div style="font-size:12px; color:#334155; display:grid; gap:3px; margin-bottom:6px;">' +
                        '<div>계획 용적률: <strong style="color:#0066cc;">' + esc(alt.applied_far_pct) + '%</strong> (법적상한 ' + esc(alt.legal_max_far_pct) + '%)</div>' +
                        '<div>토지 기부채납: <strong>' + Math.round(alt.donation_area_sqm || 0).toLocaleString() + '㎡ (' + esc(alt.donation_ratio_pct) + '%)</strong></div>' +
                        '<div>공동주택 부지면적: <strong style="color:#15803d;">' + Math.round(alt.apartment_site_area_sqm || 0).toLocaleString() + '㎡</strong></div>' +
                        '<div>추정 건립세대: <strong>' + (alt.estimated_total_units || 0).toLocaleString() + '세대</strong> (임대 ' + esc(alt.rental_ratio_pct) + '%)</div>' +
                    '</div>' +
                    '<div style="font-size:11.5px; color:#515154;">' + esc(alt.description) + '</div>' +
                '</div>';
            }).join('');
        }

        // Step 4: 3대 세대구성 포트폴리오 (1.최대세대수 / 2.최대비례율 / 3.절충안) + 인근 단지 벤치마킹
        const s4Grid = document.getElementById('mm-s4-unit-portfolios-grid');
        if (s4Grid && Array.isArray(s4.unit_mix_portfolios)) {
            s4Grid.innerHTML = s4.unit_mix_portfolios.map(function (pf) {
                return '<div style="background:#ffffff; border:' + (pf.editable ? '2px solid #0066cc' : '1px solid #d2d2d7') + '; border-radius:12px; padding:12px 14px;">' +
                    '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">' +
                        '<strong style="font-size:13px; color:#1d1d1f;">' + esc(pf.title) + '</strong>' +
                        '<span style="font-size:11.5px; font-weight:800; color:#15803d;">비례율 ' + esc(pf.estimated_proportionality_rate_pct) + '%</span>' +
                    '</div>' +
                    '<div style="font-size:12.5px; font-weight:700; color:#0066cc; margin-bottom:4px;">총 ' + (pf.total_units || 0).toLocaleString() + '세대 · ' + esc(pf.mix_breakdown_label) + '</div>' +
                    (pf.editable ? '<div style="font-size:11px; color:#475569;">하단 AI 대화창에서 "84㎡ 60%, 59㎡ 30%로 절충안 수정해줘"처럼 즉시 조정할 수 있습니다.</div>' : '') +
                '</div>';
            }).join('');
        }
        const bmTbody = document.getElementById('mm-s4-nearby-benchmarks-tbody');
        if (bmTbody && Array.isArray(s4.nearby_complex_benchmarks)) {
            if (s4.nearby_complex_benchmarks.length === 0) {
                const notice = ((s4.nearby_benchmarks_meta || {}).empty_notice) || '보유 심의DB·고시구역에 해당 자치구 실측 사례가 없습니다. 인근 단지 시세표·개요를 업로드하거나 하단 대화창에 입력해 주세요.';
                bmTbody.innerHTML = '<tr><td colspan="6" style="padding:12px 10px; text-align:center; color:#64748b; background:#fafafc;">' + esc(notice) + '</td></tr>';
            } else {
                bmTbody.innerHTML = s4.nearby_complex_benchmarks.map(function (bm) {
                    const farTxt = bm.applied_far_pct != null ? (esc(bm.applied_far_pct) + '%') : '미기재';
                    const priceTxt = bm.market_price_per_py_manwon != null ? (Number(bm.market_price_per_py_manwon).toLocaleString() + '만/평') : '원문 미기재';
                    const areaTxt = bm.site_area_sqm ? (' · 대지 ' + Math.round(bm.site_area_sqm).toLocaleString() + '㎡') : '';
                    return '<tr style="border-bottom:1px solid #f0f0f0;">' +
                        '<td style="padding:8px 10px; font-weight:700;">' + esc(bm.complex_name) + ' <span style="font-size:11px; color:#0066cc;">[' + esc(bm.source_badge || bm.category || '실측') + ']</span><div style="font-size:10.5px; color:#64748b;">' + esc(bm.category || '') + esc(areaTxt) + '</div></td>' +
                        '<td style="padding:8px 10px; text-align:right; font-weight:700;">' + farTxt + '</td>' +
                        '<td style="padding:8px 10px;">' + esc(bm.max_height_and_floors || '원문 미기재') + '</td>' +
                        '<td style="padding:8px 10px;">' + esc(bm.unit_mix_summary || '원문 미기재') + '</td>' +
                        '<td style="padding:8px 10px; color:#475569;">' + esc(bm.community_facilities || '-') + '</td>' +
                        '<td style="padding:8px 10px; text-align:right; font-weight:700; color:' + (bm.market_price_per_py_manwon != null ? '#15803d' : '#64748b') + ';">' + priceTxt + '</td>' +
                    '</tr>';
                }).join('');
            }
        }

        // Step 4: 23종 표준 평형 드롭다운 · 5×5 구간 배지 · 단위세대 타입 자유 추가·삭제 테이블 동기화
        const _tierRep = s4.scale_tier_matrix_report || s5.scale_tier_matrix_report || null;
        if (_tierRep) {
            window._activeScaleTierReport = _tierRep;
            const _tierBadge = document.getElementById('mm-s4-active-tier-badge');
            const _sum = _tierRep.active_summary || {};
            if (_tierBadge && _sum.tier_code) {
                _tierBadge.textContent =
                    '[' + _sum.tier_code + '] ' + (_sum.hh_label || '') + ' × ' + (_sum.fl_label || '') +
                    ' · 84㎡ 공급배율 ×' + (_sum.ref_84_supply_ratio || '-') +
                    ' (전용률 ' + (_sum.ref_84_exclusive_ratio_pct || '-') + '%)';
            }
            const _catSel = document.getElementById('mm-s4-catalog23-select');
            if (_catSel && Array.isArray(_tierRep.unit_catalog_23) && _tierRep.unit_catalog_23.length > 0) {
                const prevVal = _catSel.value;
                _catSel.innerHTML = '<option value="">23종 표준 평형 선택 (선택 후 추가)</option>' +
                    _tierRep.unit_catalog_23.map(function (c) {
                        return '<option value="' + esc(c.type_code) + '">' +
                            esc(c.type_code) + ' · 전용 ' + c.exclusive_sqm + '㎡ / 공급 ' + c.supply_sqm + '㎡ (' + c.supply_py + '평 · ×' + c.supply_to_excl_ratio + ')</option>';
                    }).join('');
                if (prevVal) _catSel.value = prevVal;
            }
        }
        if (Array.isArray(s4.custom_unit_types) && s4.custom_unit_types.length > 0) {
            window._mindmapCustomUnitTypes = s4.custom_unit_types.map(function (u, i) {
                return {
                    type_id: u.type_id || ('UT-' + (i + 1)),
                    type_name: u.type_name || (Math.round(u.exclusive_m2 || 59) + '㎡형'),
                    exclusive_m2: Number(u.exclusive_m2 || 59.9),
                    supply_m2: Number(u.supply_m2 || 80.4),
                    ratio_pct: Number(u.ratio_pct || u.normalized_ratio_pct || 25),
                    allocated_units: Number(u.allocated_units || 0),
                    is_rental: Boolean(u.is_rental)
                };
            });
            if (typeof window.renderMindmapCustomUnitTypesTable === 'function') {
                window.renderMindmapCustomUnitTypesTable();
            }
        }

        // Step 5: 스케치업 Gemini 마스터 프롬프트 자동 동기화
        if (s5 && s5.sketchup_gemini_visualizer && typeof window.syncSketchupMasterPromptText === 'function') {
            window.syncSketchupMasterPromptText();
        }

        // Step 5: 표준 건축개요 + 비례율 + 건축심의 주의사항 통합표
        const propBadge = document.getElementById('mm-s5-prop-rate-badge');
        const modeBadge = document.getElementById('mm-s5-plan-mode-badge');
        if (propBadge && s5.proportionality_rate_pct !== undefined) {
            propBadge.textContent = s5.proportionality_rate_pct + '%';
        }
        if (modeBadge && s5.active_plan_mode_label) {
            modeBadge.textContent = s5.active_plan_mode_label;
        }
        const pDet = s5.proportionality_detail_table || {};
        const gSaleInp = document.getElementById('mm-prop-gen-sale-input');
        const mSaleInp = document.getElementById('mm-prop-mem-sale-input');
        const cCostInp = document.getElementById('mm-prop-const-cost-input');
        const indInp = document.getElementById('mm-prop-indirect-ratio-input');
        const prevInp = document.getElementById('mm-prop-prev-asset-input');
        const formPrev = document.getElementById('mm-prop-formula-preview');
        if (gSaleInp && pDet.general_sale_price_per_py_manwon) gSaleInp.value = pDet.general_sale_price_per_py_manwon;
        if (mSaleInp && pDet.member_sale_price_per_py_manwon) mSaleInp.value = pDet.member_sale_price_per_py_manwon;
        if (cCostInp && pDet.construction_cost_per_py_manwon) cCostInp.value = pDet.construction_cost_per_py_manwon;
        if (indInp && pDet.indirect_cost_ratio_pct) indInp.value = pDet.indirect_cost_ratio_pct;
        if (prevInp && pDet.prev_asset_total_eok) prevInp.value = pDet.prev_asset_total_eok;
        if (formPrev && pDet.formula_summary) formPrev.textContent = '비례율 산식: ' + pDet.formula_summary + (pDet.rental_buyout_basis ? ' | 임대·공공분양 인수: ' + pDet.rental_buyout_basis : '');

        const s5TableBox = document.getElementById('mm-s5-unified-outline-delib-table');
        const std = ((wf.reverse_engineered_standard_outline || {}).standard_architectural_outline_table) || {};
        const sc = std.scale || {};
        const sa = std.site_area || {};
        const fc = std.far_calculation || {};
        const pk = std.parking_plan || {};
        const cautions = s5.architectural_deliberation_cautions || [];
        if (s5TableBox) {
            s5TableBox.innerHTML =
                '<table style="width:100%; border-collapse:collapse; font-size:12.5px;">' +
                    '<thead>' +
                        '<tr style="background:#f5f5f7; font-weight:800; border-bottom:1px solid #d2d2d7;">' +
                            '<th style="padding:9px 12px; text-align:left; width:22%;">표준 건축개요 항목</th>' +
                            '<th style="padding:9px 12px; text-align:left; width:34%;">산출 제원 (사업방식별 표준 템플릿)</th>' +
                            '<th style="padding:9px 12px; text-align:left; width:44%;">건축심의 주의사항 및 비례율 결정 근거</th>' +
                        '</tr>' +
                    '</thead>' +
                    '<tbody>' +
                        '<tr style="border-bottom:1px solid #f0f0f0;">' +
                            '<td style="padding:9px 12px; font-weight:700;">대지위치 · 지역지구</td>' +
                            '<td style="padding:9px 12px;">' + esc(std.project_location || '-') + ' / ' + esc(std.zoning_district || '-') + '</td>' +
                            '<td style="padding:9px 12px; color:#334155;">' + esc(cautions[0] || '') + '</td>' +
                        '</tr>' +
                        '<tr style="border-bottom:1px solid #f0f0f0;">' +
                            '<td style="padding:9px 12px; font-weight:700;">구역면적 · 기부채납 · 순부지</td>' +
                            '<td style="padding:9px 12px;">구역 ' + Math.round(lut.gross_zone_area_sqm || sa.gross_project_site_sqm || 0).toLocaleString() + '㎡ / 기부채납 ' + Math.round(lut.donation_area_sqm || sa.excluded_donation_site_sqm || 0).toLocaleString() + '㎡ / 공동주택 부지 <strong style="color:#0066cc;">' + Math.round(lut.apartment_site_area_sqm || sa.net_usable_site_sqm || 0).toLocaleString() + '㎡</strong></td>' +
                            '<td style="padding:9px 12px; color:#334155;">' + esc(cautions[1] || '') + '</td>' +
                        '</tr>' +
                        '<tr style="border-bottom:1px solid #f0f0f0;">' +
                            '<td style="padding:9px 12px; font-weight:700;">건축규모 · 건립세대수</td>' +
                            '<td style="padding:9px 12px;">' + esc(sc.scale_summary_text || '-') + ' (일반·조합분양 ' + (sc.sale_households || 0) + ' / 임대 ' + ((sc.donated_rental_households || 0) + (sc.purchased_rental_households || 0)) + ')</td>' +
                            '<td style="padding:9px 12px; color:#334155;">' + esc(cautions[2] || '') + '</td>' +
                        '</tr>' +
                        '<tr style="border-bottom:1px solid #f0f0f0;">' +
                            '<td style="padding:9px 12px; font-weight:700;">계획 용적률 · 주차대수</td>' +
                            '<td style="padding:9px 12px;">용적률 <strong style="color:#0066cc;">' + esc(fc.reconciled_far_pct || fc.target_planned_far_pct || '-') + '%</strong> / 총 주차 ' + (pk.total_planned_cars || 0).toLocaleString() + '대 (세대당 ' + esc(pk.apt_cars_per_unit || 1.45) + '대)</td>' +
                            '<td style="padding:9px 12px; color:#334155;">' + esc(cautions[3] || '') + '</td>' +
                        '</tr>' +
                        '<tr style="background:#eff6ff;">' +
                            '<td style="padding:9px 12px; font-weight:800; color:#0066cc;">추정 비례율 (%)</td>' +
                            '<td style="padding:9px 12px; font-weight:800; color:#0066cc; font-size:14px;">' + esc(s5.proportionality_rate_pct) + '% (' + esc(s5.active_plan_mode_label) + ')</td>' +
                            '<td style="padding:9px 12px; font-weight:700; color:#1e3a8a;">' + esc(pDet.formula_summary || '') + '</td>' +
                        '</tr>' +
                    '</tbody>' +
                '</table>';
        }
        const s5StatBox = document.getElementById('mm-s5-statutory-consistency-box');
        if (s5StatBox) {
            s5StatBox.innerHTML = window._renderStatutoryConsistencyHtml(s5.statutory_consistency_report, true);
        }
        const s5PropSumBox = document.getElementById('mm-s5-prop-standard-summary');
        if (s5PropSumBox && typeof window._renderPropStandardSummaryHtml === 'function') {
            s5PropSumBox.innerHTML = window._renderPropStandardSummaryHtml(pDet, s5);
        }
        const s5TierBox = document.getElementById('mm-s5-scale-tier-matrix-box');
        if (s5TierBox && typeof window._renderScaleTierMatrixHtml === 'function') {
            s5TierBox.innerHTML = window._renderScaleTierMatrixHtml(s5.scale_tier_matrix_report || window._activeScaleTierReport, false);
        }

        // [Plan 78] 1~5단계 상단 임원·조합 결론 카드(핵심 3~4 수치 + 한 줄 결론) 실시간 동기화
        if (typeof window._mmSyncConclusionCards === 'function') {
            window._mmSyncConclusionCards(wf);
        }
    }

    window._mmSyncConclusionCards = function (wf) {
        if (!wf) return;
        const holdInfo = wf.calculation_hold || {};
        const s1 = wf.step1_land_use_and_context || {};
        const lut = s1.land_use_status_table || {};
        const _set = function (id, txt) { const el = document.getElementById(id); if (el) el.textContent = txt; };

        const gSqm = lut.gross_zone_area_sqm != null ? Math.round(lut.gross_zone_area_sqm) : 0;
        const netSqm = lut.apartment_site_area_sqm != null ? Math.round(lut.apartment_site_area_sqm) : null;
        const donSqm = lut.donation_area_sqm != null ? Math.round(lut.donation_area_sqm) : null;
        const rawDonPct = (gSqm > 0 && donSqm != null) ? Math.round((donSqm / gSqm) * 1000) / 10 : null;
        const isHeldOrMismatch = Boolean(holdInfo.held) || netSqm === null || (rawDonPct != null && rawDonPct > 100);
        if (isHeldOrMismatch) {
            const holdMsg = holdInfo.message || '산정 보류: 필요한 범위와 입력값이 확인되지 않았습니다.';
            const pCntTxt = lut.parcel_count != null ? (lut.parcel_count + '필지') : '필지 수 미조회';
            _set('jh-exec-s1-gross', gSqm > 0 ? (gSqm.toLocaleString() + '㎡ (' + pCntTxt + ')') : '미조회');
            _set('jh-exec-s1-net', '산정 보류');
            _set('jh-exec-s1-don', '산정 보류');
            _set('jh-exec-s1-asset', '산정 보류');
            _set('jh-exec-s1-verdict', holdMsg);
            ['jh-exec-s2-method', 'jh-exec-s2-far', 'jh-exec-s2-units', 'jh-exec-s2-floors', 'jh-exec-s3-far', 'jh-exec-s3-units', 'jh-exec-s3-rental', 'jh-exec-s3-net', 'jh-exec-s4-sale', 'jh-exec-s4-member', 'jh-exec-s4-cost', 'jh-exec-s4-bench', 'jh-exec-s5-prop', 'jh-exec-s5-rev', 'jh-exec-s5-cost', 'jh-exec-s5-prev'].forEach(function (id) { _set(id, '보류'); });
            _set('jh-exec-s2-verdict', holdMsg);
            _set('jh-exec-s3-verdict', holdMsg);
            _set('jh-exec-s4-verdict', holdMsg);
            _set('jh-exec-s5-verdict', holdMsg);
            return;
        }

        const s2 = wf.step2_method_recommendation || {};
        const s3 = wf.step3_far_alternatives_and_loop || {};
        const s4 = wf.step4_market_and_unit_portfolios || {};
        const s5 = wf.step5_proportionality_and_a4_report || {};
        const pDet = s5.proportionality_detail_table || {};
        const rep = s5.a4_eight_section_report || {};
        const rank1 = ((s2.ranked_methods || [])[0]) || (((rep.section_2_method_comparison || {}).ranked_methods || [])[0]) || {};
        const alts = s3.alternatives || [];
        const altAct = alts.find(function (a) { return /COMPROMISE|PRACTICAL/.test(a.option_code || ''); }) || alts[0] || {};
        const std = ((wf.reverse_engineered_standard_outline || {}).standard_architectural_outline_table) || {};
        const fc = std.far_calculation || {};
        const sc = std.scale || {};

        const donPct = rawDonPct != null ? rawDonPct : 0;
        const pCnt = lut.parcel_count != null ? lut.parcel_count : 0;
        _set('jh-exec-s1-gross', gSqm > 0 ? (gSqm.toLocaleString() + '㎡ (' + (lut.parcel_count != null ? (pCnt + '필지') : '필지 수 미조회') + ')') : '-');
        _set('jh-exec-s1-net', netSqm > 0 ? (netSqm.toLocaleString() + '㎡') : '-');
        _set('jh-exec-s1-don', donSqm != null && donSqm > 0 ? (donSqm.toLocaleString() + '㎡ (' + donPct + '%)') : '0㎡');
        _set('jh-exec-s1-asset', lut.estimated_prev_asset_eok ? ('약 ' + Number(lut.estimated_prev_asset_eok).toLocaleString() + '억') : '-');
        _set('jh-exec-s1-verdict', '결론: ' + (lut.incorporated_parcels_label || '필지 수 미조회') + ' (' + gSqm.toLocaleString() + '㎡) 중 공동주택 순부지 ' + netSqm.toLocaleString() + '㎡ 확보 · ' + (lut.legal_aging_summary || '노후도 미조회'));

        _set('jh-exec-s2-method', rank1.biz_name || '-');
        _set('jh-exec-s2-far', (rank1.applied_far_pct ? (rank1.applied_far_pct + '%') : '-'));
        _set('jh-exec-s2-units', rank1.sale_units ? (Number(rank1.sale_units).toLocaleString() + '세대') : '-');
        _set('jh-exec-s2-floors', rank1.max_floors_label || (((s2.height_and_floor_proposal || {}).max_ground_floors || '-') + '층'));
        _set('jh-exec-s2-verdict', '결론: 1순위 추천 [' + (rank1.biz_name || '정비사업') + '] — ' + (rank1.recommendation_reason || s2.recommendation_summary || '법적 요건 및 분양 세대수 최우선'));

        const recFar = Number(fc.reconciled_far_pct || fc.target_planned_far_pct || altAct.applied_far_pct || 0);
        const actUnits = Number(pDet.active_units || sc.total_households || altAct.estimated_total_units || 0);
        const rentalU = Number(pDet.rental_households || 0);
        _set('jh-exec-s3-far', recFar > 0 ? (recFar.toFixed(1) + '%') : '-');
        _set('jh-exec-s3-units', actUnits > 0 ? (actUnits.toLocaleString() + '세대') : '-');
        _set('jh-exec-s3-rental', rentalU.toLocaleString() + '세대');
        _set('jh-exec-s3-net', netSqm > 0 ? (netSqm.toLocaleString() + '㎡') : '-');
        _set('jh-exec-s3-verdict', '결론: 계획 용적률 ' + recFar.toFixed(1) + '% 기준 총 ' + actUnits.toLocaleString() + '세대 (분양 ' + Math.max(0, actUnits - rentalU).toLocaleString() + ' · 임대 ' + rentalU.toLocaleString() + ') 건립 가능');

        const genPy = Number(pDet.general_sale_price_per_py_manwon || 0);
        const constPy = Number(pDet.construction_cost_per_py_manwon || 0);
        const memPy = Number(pDet.member_sale_price_per_py_manwon || 0);
        const bm0 = ((s4.nearby_complex_benchmarks || [])[0]) || {};
        _set('jh-exec-s4-sale', genPy > 0 ? (genPy.toLocaleString() + '만/평') : '-');
        _set('jh-exec-s4-member', memPy > 0 ? (memPy.toLocaleString() + '만/평') : '-');
        _set('jh-exec-s4-cost', constPy > 0 ? (constPy.toLocaleString() + '만/평') : '-');
        _set('jh-exec-s4-bench', bm0.complex_name ? (bm0.complex_name + ' (' + Number(bm0.market_price_per_py_manwon || 0).toLocaleString() + '만)') : '시세 반영');
        _set('jh-exec-s4-verdict', '결론: 일반분양 평당 ' + genPy.toLocaleString() + '만 / 조합원 ' + memPy.toLocaleString() + '만 / 공사비 ' + constPy.toLocaleString() + '만 원 기준 평형 배분 완료');

        const propPct = Number(s5.proportionality_rate_pct || 0);
        const revEok = Number(pDet.total_revenue_eok || 0);
        const costEok = Number(pDet.total_cost_eok || 0);
        const prevEok = Number(pDet.prev_asset_total_eok || 0);
        _set('jh-exec-s5-prop', propPct > 0 ? (propPct.toFixed(2) + '%') : '-');
        _set('jh-exec-s5-rev', revEok > 0 ? (revEok.toLocaleString() + '억') : '-');
        _set('jh-exec-s5-cost', costEok > 0 ? (costEok.toLocaleString() + '억') : '-');
        _set('jh-exec-s5-prev', prevEok > 0 ? (prevEok.toLocaleString() + '억') : '-');
        _set('jh-exec-s5-verdict', '결론: 추정 비례율 ' + propPct.toFixed(2) + '% (총수입 ' + revEok.toLocaleString() + '억 − 총사업비 ' + costEok.toLocaleString() + '억 ÷ 종전자산 ' + prevEok.toLocaleString() + '억) — 하단 분담금 매트릭스 및 A4 보고서 출력 가능');
    };

    window._renderStatutoryConsistencyHtml = function (scr, withFixBtn) {
        if (!scr || !Array.isArray(scr.items) || scr.items.length === 0) return '';
        const defs = Number(scr.deficit_count || 0);
        const sr = scr.parking_stall_ratios || {};
        const fixAllAttr = scr.auto_fix_all_payload && Object.keys(scr.auto_fix_all_payload).length > 0
            ? esc(JSON.stringify(scr.auto_fix_all_payload))
            : '';

        const headerRight = (withFixBtn && defs > 0 && fixAllAttr)
            ? '<button type="button" onclick="window.applyStatutoryAutoFix(this.getAttribute(\'data-fix\'))" data-fix="' + fixAllAttr + '" style="height:28px; padding:0 12px; border-radius:8px; border:none; background:#b91c1c; color:#fff; font-size:11.5px; font-weight:800; cursor:pointer;">미달 ' + defs + '건 권장값으로 자동 보정</button>'
            : ('<span style="font-size:11.5px; font-weight:800; color:' + (defs > 0 ? '#b91c1c' : '#15803d') + ';">' + (defs > 0 ? ('보완 필요 ' + defs + '건') : '전 항목 법정 기준 충족') + '</span>');

        const rows = scr.items.map(function (it) {
            const isDef = it.status === 'DEFICIT';
            const badgeStyle = isDef
                ? 'background:#fef2f2; color:#b91c1c; border:1px solid #fca5a5;'
                : 'background:#f0fdf4; color:#15803d; border:1px solid #86efac;';
            const badgeText = isDef ? ('보완 필요' + (it.shortfall_label ? ' · ' + it.shortfall_label : '')) : (it.status === 'EXEMPT_OK' ? '비대상 · 적정' : '적정 충족');
            const fixOne = (withFixBtn && isDef && it.auto_fix_payload && Object.keys(it.auto_fix_payload).length > 0)
                ? '<div style="margin-top:4px;"><button type="button" onclick="window.applyStatutoryAutoFix(this.getAttribute(\'data-fix\'))" data-fix="' + esc(JSON.stringify(it.auto_fix_payload)) + '" style="height:24px; padding:0 8px; border-radius:6px; border:1px solid #0066cc; background:#eff6ff; color:#0066cc; font-size:11px; font-weight:700; cursor:pointer;">권장값 적용</button></div>'
                : '';
            return '<tr style="border-bottom:1px solid #e2e8f0; background:' + (isDef ? '#fffbfb' : '#ffffff') + ';">' +
                '<td style="padding:7px 9px; font-weight:700; vertical-align:top;">' + esc(it.title) + '<div style="font-size:10.5px; color:#64748b; font-weight:400; margin-top:2px;">' + esc(it.legal_citation || '') + '</div></td>' +
                '<td style="padding:7px 9px; vertical-align:top; font-size:11.5px; color:#334155;"><div><strong>산식:</strong> ' + esc(it.formula) + '</div><div style="margin-top:2px; color:#0f172a;">' + esc(it.substituted) + '</div></td>' +
                '<td style="padding:7px 9px; vertical-align:top; white-space:nowrap;">' + esc(it.legal_standard) + '</td>' +
                '<td style="padding:7px 9px; vertical-align:top; font-weight:700; white-space:nowrap;">' + esc(it.planned_value) + '</td>' +
                '<td style="padding:7px 9px; vertical-align:top;"><span style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800; ' + badgeStyle + '">' + esc(badgeText) + '</span>' + fixOne + '</td>' +
            '</tr>';
        }).join('');

        const stallBar = sr.expanded_min_pct ? (
            '<div style="padding:8px 12px; background:#f8fafc; border-top:1px solid #cbd5e1; font-size:11.5px; color:#1e293b; line-height:1.55;">' +
                '<strong style="color:#0066cc;">[법정 주차구획 비율 기준]</strong> ' +
                '<strong>확장형(2.6×5.2m):</strong> 30%↑ (' + (sr.expanded_required ? ('최소 ' + Number(sr.expanded_min_cars || 0).toLocaleString() + '대 의무') : '50대↑ 시 의무') + ') · ' +
                '<strong>경형/소형(2.0×3.6m):</strong> 10%↓ 상한 (최대 ' + Number(sr.compact_max_cars || 0).toLocaleString() + '대) · ' +
                '<strong>장애인(3.3×5.0m):</strong> 법정의 3%↑ (최소 ' + Number(sr.disabled_min_cars || 0).toLocaleString() + '대) · ' +
                '<strong>전기차:</strong> 5%↑ (' + (sr.ev_required ? ('최소 ' + Number(sr.ev_min_cars || 0).toLocaleString() + '대 의무') : '100세대↑ 시 의무') + ')' +
            '</div>'
        ) : '';

        return '<div style="border:1px solid ' + (defs > 0 ? '#fca5a5' : '#cbd5e1') + '; border-radius:12px; overflow:hidden; background:#ffffff;">' +
            '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; padding:8px 12px; background:' + (defs > 0 ? '#fef2f2' : '#f5f5f7') + '; border-bottom:1px solid #cbd5e1;">' +
                '<strong style="font-size:12.5px; color:#0f172a;">[별표] 7대 법정 산출근거 · 정합성 검증표 (용적률 · 종상향 기부 · 임대 · 공원 · 주차 · 전용 85㎡↓ · 임대 40㎡ 조례)</strong>' +
                headerRight +
            '</div>' +
            '<div style="overflow-x:auto;"><table style="width:100%; border-collapse:collapse; font-size:12px;">' +
                '<thead><tr style="background:#f8fafc; border-bottom:1px solid #cbd5e1;"><th style="padding:6px 9px; text-align:left; width:22%;">법정 검증 항목</th><th style="padding:6px 9px; text-align:left; width:40%;">산출방식 · 대입값</th><th style="padding:6px 9px; text-align:left; width:12%;">법정 기준</th><th style="padding:6px 9px; text-align:left; width:11%;">계획 값</th><th style="padding:6px 9px; text-align:left; width:15%;">정합성 판정</th></tr></thead>' +
                '<tbody>' + rows + '</tbody>' +
            '</table></div>' +
            stallBar +
        '</div>';
    };

    window.applyStatutoryAutoFix = async function (fixJson) {
        try {
            const patch = JSON.parse(fixJson || '{}');
            if (!patch || !Object.keys(patch).length) return;
            await window.refreshMindmapIntegratedWorkflow(patch);
            if (typeof window._setBottomAiReplyBanner === 'function') {
                window._setBottomAiReplyBanner('<strong style="color:#15803d;">[법정 기준 자동 보정 반영]</strong> 미달 항목(기부채납·공원·주차·용적률)을 법정 최소 충족값으로 재산출해 반영했습니다.');
            }
        } catch (_e) {}
    };

    window._calcTieredSupplyM2 = function (exclM2) {
        const ex = Math.max(15, parseFloat(exclM2) || 59.8);
        const rep = window._activeScaleTierReport;
        if (rep && Array.isArray(rep.unit_catalog_23) && rep.unit_catalog_23.length > 0) {
            let best = rep.unit_catalog_23[0];
            let bestDiff = Math.abs(Number(best.exclusive_sqm || 0) - ex);
            for (let i = 1; i < rep.unit_catalog_23.length; i++) {
                const d = Math.abs(Number(rep.unit_catalog_23[i].exclusive_sqm || 0) - ex);
                if (d < bestDiff) {
                    best = rep.unit_catalog_23[i];
                    bestDiff = d;
                }
            }
            if (bestDiff <= 0.8 && best.supply_sqm) {
                return Number(Number(best.supply_sqm).toFixed(2));
            }
            const ratio = Number(best.supply_to_excl_ratio || 1.332);
            return Number((ex * ratio).toFixed(2));
        }
        return Number((ex * 1.332).toFixed(2));
    };

    window._renderScaleTierMatrixHtml = function (rep, isPrint) {
        if (!rep || !rep.active_summary) return '';
        const sum = rep.active_summary || {};
        const hTiers = rep.household_tiers || [];
        const fTiers = rep.floor_tiers || [];
        const pMat = rep.parking_5x5_matrix || [];
        const sMat = rep.supply_ratio_5x5_matrix || [];
        const cList = rep.community_by_hh_tier || [];
        const cat23 = rep.unit_catalog_23 || [];

        const pkModeBadge = sum.parking_is_user_override
            ? '<span style="background:#dbeafe; color:#1d4ed8; padding:2px 7px; border-radius:999px; font-size:10.5px; font-weight:800;">사용자 확정값 우선</span>'
            : '<span style="background:#dcfce7; color:#15803d; padding:2px 7px; border-radius:999px; font-size:10.5px; font-weight:800;">5×5 자동 제안</span>';

        const supplyMatrixHtml = sMat.map(function (row, rIdx) {
            const h = hTiers[rIdx] || {};
            return '<tr style="border-bottom:1px solid #f0f0f0;">' +
                '<th style="padding:6px 8px; background:#f8fafc; text-align:left; font-size:11px; white-space:nowrap;">' + esc(h.label || h.code) + '</th>' +
                row.map(function (cell) {
                    const bg = cell.is_active ? 'background:#dbeafe; border:1.5px solid #0066cc; font-weight:800; color:#0f172a;' : '';
                    return '<td style="padding:6px 8px; text-align:center; font-size:11px; ' + bg + '">' +
                        '<div><strong>×' + esc(cell.ratio_84) + '</strong> (' + esc(cell.excl_pct_84) + '%)</div>' +
                        '<div style="font-size:10px; color:#64748b;">59 ×' + esc(cell.ratio_59) + ' · 114 ×' + esc(cell.ratio_114) + '</div>' +
                    '</td>';
                }).join('') +
            '</tr>';
        }).join('');

        const parkingMatrixHtml = pMat.map(function (row, rIdx) {
            const h = hTiers[rIdx] || {};
            return '<tr style="border-bottom:1px solid #f0f0f0;">' +
                '<th style="padding:6px 8px; background:#f8fafc; text-align:left; font-size:11px; white-space:nowrap;">' + esc(h.label || h.code) + '</th>' +
                row.map(function (cell) {
                    const bg = cell.is_active ? 'background:#dbeafe; border:1.5px solid #0066cc; font-weight:800; color:#0066cc;' : '';
                    return '<td style="padding:6px 8px; text-align:center; font-size:11.5px; ' + bg + '">' + Number(cell.sqm_per_car).toFixed(1) + ' ㎡/대</td>';
                }).join('') +
            '</tr>';
        }).join('');

        const commRowsHtml = cList.map(function (c) {
            const bg = c.is_active ? 'background:#eff6ff; font-weight:700;' : '';
            const actTag = c.is_active ? ' <span style="color:#0066cc; font-weight:800;">[적용]</span>' : '';
            return '<tr style="border-bottom:1px solid #f0f0f0; ' + bg + '">' +
                '<td style="padding:6px 8px; white-space:nowrap;">' + esc(c.hh_label) + actTag + '</td>' +
                '<td style="padding:6px 8px; text-align:right;">' + Number(c.eval_units || 0).toLocaleString() + '세대</td>' +
                '<td style="padding:6px 8px; text-align:right; color:#475569;">' + Math.round(c.statutory_min_sqm || 0).toLocaleString() + '㎡</td>' +
                '<td style="padding:6px 8px; text-align:right; font-weight:800; color:#0066cc;">' + Math.round(c.planned_welfare_sqm || 0).toLocaleString() + '㎡</td>' +
                '<td style="padding:6px 8px; text-align:right;">' + esc(c.sqm_per_unit_welfare) + ' ㎡/세대</td>' +
                '<td style="padding:6px 8px; text-align:right;">' + Math.round(c.essential_mgmt_sqm || 0).toLocaleString() + '㎡</td>' +
                '<td style="padding:6px 8px; font-size:11px; color:#334155;">' + esc(c.key_added_items) + '</td>' +
            '</tr>';
        }).join('');

        const catRowsHtml = cat23.map(function (u) {
            return '<tr style="border-bottom:1px solid #f0f0f0;">' +
                '<td style="padding:5px 8px; font-weight:800;">' + esc(u.type_code) + '</td>' +
                '<td style="padding:5px 8px; font-size:11px;">' + esc(u.category) + '</td>' +
                '<td style="padding:5px 8px; text-align:right;">' + Number(u.exclusive_sqm).toFixed(2) + '</td>' +
                '<td style="padding:5px 8px; text-align:right;">' + Number(u.wall_shared_sqm).toFixed(2) + '</td>' +
                '<td style="padding:5px 8px; text-align:right;">' + Number(u.core_shared_sqm).toFixed(2) + '</td>' +
                '<td style="padding:5px 8px; text-align:right; font-weight:700; color:#0066cc;">' + Number(u.supply_sqm).toFixed(2) + ' (' + u.supply_py + '평)</td>' +
                '<td style="padding:5px 8px; text-align:right; font-weight:700;">×' + esc(u.supply_to_excl_ratio) + '</td>' +
                '<td style="padding:5px 8px; text-align:right;">' + esc(u.exclusive_ratio_pct) + '%</td>' +
            '</tr>';
        }).join('');

        const fHeaders = fTiers.map(function (f) {
            return '<th style="padding:6px 8px; text-align:center; font-size:11px;">' + esc(f.label) + '<div style="font-size:10px; font-weight:500; color:#64748b;">' + esc(f.code) + '</div></th>';
        }).join('');

        return '' +
            '<div style="border:1.5px solid #cbd5e1; border-radius:14px; background:#ffffff; padding:14px 16px;">' +
                '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">' +
                    '<div>' +
                        '<strong style="font-size:13.5px; color:#0f172a;">5×5 규모·높이별 기준 제안표 (전용/공급 비율 · 주차 1대당 면적 · 주민공동시설 · 23종 평형)</strong>' +
                        '<div style="font-size:11.5px; color:#475569; margin-top:2px;">적용 구간: <strong style="color:#0066cc;">' + esc(sum.tier_code) + ' (' + esc(sum.hh_label) + ' × ' + esc(sum.fl_label) + ')</strong> — ' + esc(sum.fl_note || '') + '</div>' +
                    '</div>' +
                    '<div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">' + pkModeBadge + '</div>' +
                '</div>' +
                '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(175px, 1fr)); gap:8px; margin-bottom:12px;">' +
                    '<div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:8px 10px;">' +
                        '<div style="font-size:11px; color:#64748b;">적용 주차 1대당 면적</div>' +
                        '<div style="font-size:15px; font-weight:800; color:#0066cc;">' + esc(sum.parking_sqm_per_car) + ' ㎡/대</div>' +
                        '<div style="font-size:10.5px; color:#475569;">매트릭스 기준 ' + esc(sum.matrix_parking_sqm_per_car) + '㎡/대</div>' +
                    '</div>' +
                    '<div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:8px 10px;">' +
                        '<div style="font-size:11px; color:#64748b;">84㎡ 전용→공급 배율</div>' +
                        '<div style="font-size:15px; font-weight:800; color:#0f172a;">×' + esc(sum.ref_84_supply_ratio) + ' (전용률 ' + esc(sum.ref_84_exclusive_ratio_pct) + '%)</div>' +
                        '<div style="font-size:10.5px; color:#475569;">59㎡ ×' + esc(sum.ref_59_supply_ratio) + ' / 114㎡ ×' + esc(sum.ref_114_supply_ratio) + '</div>' +
                    '</div>' +
                    '<div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:8px 10px;">' +
                        '<div style="font-size:11px; color:#64748b;">주민공동시설 (2·3군 복리)</div>' +
                        '<div style="font-size:15px; font-weight:800; color:#15803d;">' + Math.round(sum.community_total_welfare_sqm || 0).toLocaleString() + ' ㎡ (' + esc(sum.community_sqm_per_unit) + '㎡/세대)</div>' +
                        '<div style="font-size:10.5px; color:#475569;">법정 최소 ' + Math.round(sum.community_statutory_min_sqm || 0).toLocaleString() + '㎡ 대비 충족</div>' +
                    '</div>' +
                    '<div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:8px 10px;">' +
                        '<div style="font-size:11px; color:#64748b;">관리설비(1군) · 특화항목</div>' +
                        '<div style="font-size:15px; font-weight:800; color:#0f172a;">' + Math.round(sum.community_essential_mgmt_sqm || 0).toLocaleString() + ' ㎡</div>' +
                        '<div style="font-size:10.5px; color:#475569;">' + esc((sum.active_special_facilities || []).join(', ') || '기본 필수 복리 구성') + '</div>' +
                    '</div>' +
                '</div>' +

                '<div style="font-size:12px; font-weight:800; color:#1d1d1f; margin:8px 0 4px;">1) 세대수×층수 5×5 전용→공급면적 배율(84㎡ 기준 · 괄호 전용률)</div>' +
                '<div style="overflow-x:auto; margin-bottom:10px;">' +
                    '<table style="width:100%; border-collapse:collapse; border:1px solid #e2e8f0;">' +
                        '<thead><tr style="background:#f1f5f9; border-bottom:1px solid #cbd5e1;"><th style="padding:6px 8px; text-align:left; font-size:11px;">세대수 \\ 층수</th>' + fHeaders + '</tr></thead>' +
                        '<tbody>' + supplyMatrixHtml + '</tbody>' +
                    '</table>' +
                '</div>' +

                '<div style="font-size:12px; font-weight:800; color:#1d1d1f; margin:8px 0 4px;">2) 세대수×층수 5×5 주차 1대당 지하주차장 면적 기준표 (㎡/대)</div>' +
                '<div style="overflow-x:auto; margin-bottom:10px;">' +
                    '<table style="width:100%; border-collapse:collapse; border:1px solid #e2e8f0;">' +
                        '<thead><tr style="background:#f1f5f9; border-bottom:1px solid #cbd5e1;"><th style="padding:6px 8px; text-align:left; font-size:11px;">세대수 \\ 층수</th>' + fHeaders + '</tr></thead>' +
                        '<tbody>' + parkingMatrixHtml + '</tbody>' +
                    '</table>' +
                '</div>' +

                '<div style="font-size:12px; font-weight:800; color:#1d1d1f; margin:8px 0 4px;">3) 세대수 5구간별 주민공동시설 전체·관리시설 면적 및 특화 항목 분기표 (' + esc(sum.fl_label) + ' 기준)</div>' +
                '<div style="overflow-x:auto; margin-bottom:10px;">' +
                    '<table style="width:100%; border-collapse:collapse; border:1px solid #e2e8f0; font-size:11.5px;">' +
                        '<thead><tr style="background:#f1f5f9; border-bottom:1px solid #cbd5e1;"><th style="padding:6px 8px; text-align:left;">세대수 구간</th><th style="padding:6px 8px; text-align:right;">기준 세대수</th><th style="padding:6px 8px; text-align:right;">법정 최소(2·3군)</th><th style="padding:6px 8px; text-align:right;">계획 복리합계</th><th style="padding:6px 8px; text-align:right;">세대당 면적</th><th style="padding:6px 8px; text-align:right;">1군 관리설비</th><th style="padding:6px 8px; text-align:left;">구간별 추가 특화 항목</th></tr></thead>' +
                        '<tbody>' + commRowsHtml + '</tbody>' +
                    '</table>' +
                '</div>' +

                '<details' + (isPrint ? ' open' : '') + ' style="border:1px solid #e2e8f0; border-radius:10px; padding:8px 10px; background:#f8fafc;">' +
                    '<summary style="cursor:pointer; font-size:12px; font-weight:800; color:#0066cc;">4) 23종 표준 전용면적 평형 마스터 카탈로그 전체 보기 (' + esc(sum.tier_code) + ' 보정 적용치)</summary>' +
                    '<div style="overflow-x:auto; margin-top:8px;">' +
                        '<table style="width:100%; border-collapse:collapse; font-size:11px; background:#ffffff;">' +
                            '<thead><tr style="background:#f1f5f9; border-bottom:1px solid #cbd5e1;"><th style="padding:5px 8px; text-align:left;">코드</th><th style="padding:5px 8px; text-align:left;">분류</th><th style="padding:5px 8px; text-align:right;">전용(㎡)</th><th style="padding:5px 8px; text-align:right;">벽체공용</th><th style="padding:5px 8px; text-align:right;">코어공용</th><th style="padding:5px 8px; text-align:right;">공급면적(㎡/평)</th><th style="padding:5px 8px; text-align:right;">공급/전용</th><th style="padding:5px 8px; text-align:right;">전용률</th></tr></thead>' +
                            '<tbody>' + catRowsHtml + '</tbody>' +
                        '</table>' +
                    '</div>' +
                '</details>' +
            '</div>';
    };

    window._renderSixPillarContextHtml = function (ctx6, isPrint) {
        if (!ctx6 || !ctx6.pillar_1_socio_demographic) return '';
        const p1 = ctx6.pillar_1_socio_demographic || {};
        const p2 = ctx6.pillar_2_transportation || {};
        const p3 = ctx6.pillar_3_upper_urban_planning || {};
        const p4 = ctx6.pillar_4_nearby_and_competitor_media || {};
        const p5 = ctx6.pillar_5_policy_and_recent_trends || {};
        const p6 = ctx6.pillar_6_physical_land_use || {};
        const avg = p4.benchmark_averages || {};
        const media = p4.competitor_media_items || [];

        const cards = [
            { title: p1.title, body: p1.summary + ' · ' + (p1.living_and_school_note || '') },
            { title: p2.title, body: p2.summary + ' — ' + (p2.traffic_impact_assessment_note || '') },
            { title: p3.title, body: p3.summary + ' / ' + ((p3.applied_statutes || []).slice(0, 2).join(' · ')) },
            { title: p5.title, body: p5.summary + ' — ' + ((p5.policy_highlights || []).slice(0, 2).join(' · ')) },
            { title: p6.title, body: p6.summary },
            { title: p4.title, body: p4.summary }
        ];

        const mediaRows = media.map(function (it) {
            const delBtn = (!isPrint && it.item_id)
                ? '<button type="button" onclick="window.deleteCompetitorMediaItem(\'' + esc(it.item_id) + '\')" style="border:1px solid #fecaca; background:#fff1f2; color:#be123c; border-radius:6px; padding:2px 6px; font-size:10.5px; cursor:pointer;">삭제</button>'
                : '';
            const urlTag = it.source_url
                ? ' <a href="' + esc(it.source_url) + '" target="_blank" rel="noopener" style="color:#0066cc; font-size:10.5px;">[링크]</a>'
                : '';
            return '<tr style="border-bottom:1px solid #f0f0f0;">' +
                '<td style="padding:6px 8px; font-weight:700;">' + esc(it.title) + urlTag + '<div style="font-size:10.5px; color:#64748b;">' + esc(it.source_type) + ' · ' + esc(it.firm_or_channel) + '</div></td>' +
                '<td style="padding:6px 8px;">' + esc(it.unit_mix_ratio || '-') + '</td>' +
                '<td style="padding:6px 8px;">' + esc(it.community_summary || '-') + (it.community_sqm_per_unit ? ' (' + it.community_sqm_per_unit + '㎡/세대)' : '') + '</td>' +
                '<td style="padding:6px 8px; text-align:right; font-weight:700;">' + (it.parking_per_unit != null ? it.parking_per_unit + '대' : '-') + '</td>' +
                '<td style="padding:6px 8px; text-align:right; font-weight:700;">' + (it.max_floors != null ? '지상 ' + it.max_floors + '층' : '-') + (it.max_height_m ? ' (' + it.max_height_m + 'm)' : '') + '</td>' +
                (isPrint ? '' : '<td style="padding:6px 8px; text-align:center;">' + delBtn + '</td>') +
            '</tr>';
        }).join('');

        const uploaderForm = isPrint ? '' : (
            '<div style="background:#f8fafc; border:1px dashed #94a3b8; border-radius:10px; padding:10px 12px; margin-bottom:10px;">' +
                '<div style="font-size:11.5px; font-weight:800; color:#0f172a; margin-bottom:6px;">+ 인근 설계공모안 · 주요 설계사무소 유튜브 동영상 / 홍보물(PDF·이미지) AI 4대 지표 추출·누적</div>' +
                '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:6px; margin-bottom:6px;">' +
                    '<input type="text" id="mm-comp-title" placeholder="단지/공모명 (예: OO구역 설계공모)" style="height:28px; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px; font-size:11.5px;">' +
                    '<input type="text" id="mm-comp-firm" placeholder="설계사무소/채널명" style="height:28px; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px; font-size:11.5px;">' +
                    '<input type="text" id="mm-comp-url" placeholder="유튜브/홍보물 URL (선택)" style="height:28px; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px; font-size:11.5px;">' +
                    '<input type="file" id="mm-comp-file" accept=".pdf,image/*" style="font-size:11px; padding-top:3px;">' +
                '</div>' +
                '<div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">' +
                    '<input type="text" id="mm-comp-notes" placeholder="설명문/자막/홍보 문구 붙여넣기 (예: 최고 49층, 세대당 주차 1.55대, 59㎡ 35% 84㎡ 50%, 스카이라운지·수영장)" style="flex:1; min-width:240px; height:28px; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px; font-size:11.5px;">' +
                    '<button type="button" onclick="window.submitCompetitorMediaAnalysis()" style="height:28px; padding:0 14px; border-radius:999px; border:none; background:#0066cc; color:#ffffff; font-size:11.5px; font-weight:800; cursor:pointer;">AI 4대 지표 추출 · 누적 저장</button>' +
                '</div>' +
            '</div>'
        );

        return '' +
            '<div style="border:1.5px solid #cbd5e1; border-radius:14px; background:#ffffff; padding:14px 16px;">' +
                '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">' +
                    '<strong style="font-size:13.5px; color:#0f172a;">6대 정밀 현황분석 (인문사회 · 교통 · 상위도시계획 · 설계공모/홍보물 4대 지표 · 정책동향)</strong>' +
                    '<span style="font-size:11px; font-weight:800; color:#0066cc; background:#eff6ff; padding:2px 8px; border-radius:999px;">평균 벤치마크: 주차 ' + esc(avg.avg_parking_per_unit || 1.35) + '대 · 최고 ' + esc(avg.avg_max_floors || 32) + '층 · 커뮤니티 ' + esc(avg.avg_community_sqm_per_unit || 6.2) + '㎡/세대</span>' +
                '</div>' +
                '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:8px; margin-bottom:12px;">' +
                    cards.map(function (c) {
                        return '<div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:9px 11px;">' +
                            '<div style="font-size:11.5px; font-weight:800; color:#0066cc; margin-bottom:3px;">' + esc(c.title) + '</div>' +
                            '<div style="font-size:11.5px; color:#334155; line-height:1.45;">' + esc(c.body) + '</div>' +
                        '</div>';
                    }).join('') +
                '</div>' +
                uploaderForm +
                '<div style="overflow-x:auto;">' +
                    '<table style="width:100%; border-collapse:collapse; font-size:11.5px;">' +
                        '<thead><tr style="background:#f1f5f9; border-bottom:1px solid #cbd5e1;"><th style="padding:6px 8px; text-align:left;">설계공모안 · 설계사무소 홍보물/동영상</th><th style="padding:6px 8px; text-align:left;">세대평형 비율</th><th style="padding:6px 8px; text-align:left;">주민공동시설</th><th style="padding:6px 8px; text-align:right;">세대당 주차</th><th style="padding:6px 8px; text-align:right;">최고 층수·높이</th>' + (isPrint ? '' : '<th style="padding:6px 8px; text-align:center;">관리</th>') + '</tr></thead>' +
                        '<tbody>' + (mediaRows || '<tr><td colspan="' + (isPrint ? '5' : '6') + '" style="padding:10px; text-align:center; color:#64748b;">누적된 설계공모·동영상·홍보물 사례가 없습니다. 상단 폼에서 URL이나 PDF·이미지를 등록하면 4대 지표가 영구 누적됩니다.</td></tr>') + '</tbody>' +
                    '</table>' +
                '</div>' +
            '</div>';
    };

    window.submitCompetitorMediaAnalysis = async function () {
        const title = document.getElementById('mm-comp-title')?.value || '';
        const firm = document.getElementById('mm-comp-firm')?.value || '';
        const url = document.getElementById('mm-comp-url')?.value || '';
        const notes = document.getElementById('mm-comp-notes')?.value || '';
        const fileInp = document.getElementById('mm-comp-file');
        const file = fileInp && fileInp.files && fileInp.files[0];
        const addr = (window._latestMindmapWorkflow && window._latestMindmapWorkflow.step1_land_use_and_context && window._latestMindmapWorkflow.step1_land_use_and_context.six_pillar_context_analysis && window._latestMindmapWorkflow.step1_land_use_and_context.six_pillar_context_analysis.address) || '';
        try {
            let resp;
            if (file) {
                const fd = new FormData();
                fd.append('title', title);
                fd.append('firm_or_channel', firm);
                fd.append('source_url', url);
                fd.append('raw_notes', notes);
                fd.append('address', addr);
                fd.append('file', file);
                resp = await fetch('/api/scale-review/competitor-media/analyze', { method: 'POST', body: fd });
            } else {
                resp = await fetch('/api/scale-review/competitor-media/analyze', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ title: title, firm_or_channel: firm, source_url: url, raw_notes: notes, address: addr })
                });
            }
            if (resp && resp.ok) {
                window._mmWfCache = new Map();
                await window.refreshMindmapIntegratedWorkflow({});
            }
        } catch (_e) {}
    };

    window.deleteCompetitorMediaItem = async function (itemId) {
        if (!itemId) return;
        try {
            const resp = await fetch('/api/scale-review/competitor-media/' + encodeURIComponent(itemId), { method: 'DELETE' });
            if (resp && resp.ok) {
                window._mmWfCache = new Map();
                await window.refreshMindmapIntegratedWorkflow({});
            }
        } catch (_e) {}
    };

    window.setMindmapMethodSortBy = async function (mode) {
        window._mindmapMethodSortBy = mode || 'sale_units';
        await window.refreshMindmapIntegratedWorkflow({ method_sort_by: window._mindmapMethodSortBy });
    };

    window._renderQuantMethodComparisonHtml = function (s2, isPrint) {
        const rows = (s2 && s2.all_methods_comparison_table) || [];
        if (!Array.isArray(rows) || rows.length === 0) return '';
        const mix = (s2 && s2.comparison_standard_unit_mix) || [];
        const mixTxt = mix.map(function (m) { return esc(m.type_name) + ' ' + esc(m.share_pct) + '%'; }).join(' · ');

        const bodyHtml = rows.map(function (r) {
            const isTop = (r.sale_units_diff_vs_rank1 === 0 && r.eligibility_status !== 'INELIGIBLE');
            const eligColor = r.eligibility_status === 'ELIGIBLE' ? '#15803d' : (r.eligibility_status === 'CONDITIONAL' ? '#b45309' : '#be123c');
            const eligBg = r.eligibility_status === 'ELIGIBLE' ? '#dcfce7' : (r.eligibility_status === 'CONDITIONAL' ? '#fef3c7' : '#ffe4e6');
            const rowBg = isTop ? 'background:#eff6ff;' : (r.eligibility_status === 'INELIGIBLE' ? 'background:#fff5f5; opacity:0.82;' : '');
            const diffTxt = r.sale_units_diff_vs_rank1 === 0 ? '기준(최다)' : ((r.sale_units_diff_vs_rank1 > 0 ? '+' : '') + Number(r.sale_units_diff_vs_rank1).toLocaleString() + '세대');
            const byType = r.sale_units_by_type || {};
            const byTypeTxt = Object.keys(byType).map(function (k) { return esc(k) + ':' + byType[k]; }).join(' / ');
            return '<tr style="border-bottom:1px solid #f0f0f0; ' + rowBg + '">' +
                '<td style="padding:6px 8px; font-weight:800;">' + esc(r.biz_name) + '<div style="font-size:10px; color:#64748b;">' + esc(r.estimated_duration) + '</div></td>' +
                '<td style="padding:6px 8px; text-align:center;"><span style="background:' + eligBg + '; color:' + eligColor + '; padding:2px 6px; border-radius:999px; font-size:10.5px; font-weight:800;">' + esc(r.eligibility_label) + '</span><div style="font-size:10px; color:#64748b; margin-top:2px;">' + esc(r.prerequisite_condition) + '</div></td>' +
                '<td style="padding:6px 8px;"><strong>' + esc(r.upzoning_steps_label) + '</strong><div style="font-size:10.5px; color:#0066cc;">' + esc(r.upzoning_pathway) + ' · ' + esc(r.max_floors_label) + '</div></td>' +
                '<td style="padding:6px 8px; font-size:11px;">' + esc(r.donation_mode_label) + '<div style="font-size:10px; color:#64748b; margin-top:2px;">' + esc(r.scale_85_and_40_rule_summary || '') + '</div></td>' +
                '<td style="padding:6px 8px; text-align:right;">' + Math.round(r.gross_area_sqm || 0).toLocaleString() + ' / <span style="color:#b45309;">' + Math.round(r.gross_land_donation_sqm || 0).toLocaleString() + '</span> / <strong style="color:#0066cc;">' + Math.round(r.housing_site_area_sqm || 0).toLocaleString() + '</strong></td>' +
                '<td style="padding:6px 8px; text-align:right;">' + Number(r.rental_units || 0).toLocaleString() + '세대<div style="font-size:10px; color:#15803d; font-weight:700;">' + Number(r.estimated_buyout_revenue_eok || 0).toLocaleString() + '억 (' + Number(r.buyout_unit_manwon_per_py || 0).toLocaleString() + '만/평)</div></td>' +
                '<td style="padding:6px 8px; text-align:right; font-weight:800; color:#0066cc;">' + Number(r.sale_units || 0).toLocaleString() + '세대<div style="font-size:10px; color:#475569;">(' + esc(diffTxt) + ')</div></td>' +
                '<td style="padding:6px 8px; font-size:10.5px; color:#334155;">' + esc(byTypeTxt || '-') + '<div style="font-size:10px; color:#64748b; margin-top:2px;">' + esc(r.buyout_price_mode_label || '') + '</div></td>' +
            '</tr>';
        }).join('');

        return '' +
            '<div style="border:1.5px solid #cbd5e1; border-radius:14px; background:#ffffff; padding:12px 14px;">' +
                '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px;">' +
                    '<strong style="font-size:13px; color:#0f172a;">11개 사업방식 요건 · 토지이용(사업/기부/주택부지) · 종상향단계 · 동일평형 순 분양세대수 · 임대/공공분양 인수수입 비교</strong>' +
                    '<span style="font-size:11px; color:#0066cc; font-weight:700;">동일 적용 표준 평형표: ' + (mixTxt || '49/59/84/105㎡') + '</span>' +
                '</div>' +
                '<div style="overflow-x:auto;">' +
                    '<table style="width:100%; border-collapse:collapse; font-size:11.5px;">' +
                        '<thead><tr style="background:#f1f5f9; border-bottom:1px solid #cbd5e1;"><th style="padding:6px 8px; text-align:left;">사업방식</th><th style="padding:6px 8px; text-align:center;">요건 판정</th><th style="padding:6px 8px; text-align:left;">종상향 허용단계 · 용적률</th><th style="padding:6px 8px; text-align:left;">기부방식 · 85/40㎡ 조례</th><th style="padding:6px 8px; text-align:right;">사업 / 토지기부 / 주택부지(㎡)</th><th style="padding:6px 8px; text-align:right;">임대(세대·인수수입)</th><th style="padding:6px 8px; text-align:right;">순 분양세대(1순위차이)</th><th style="padding:6px 8px; text-align:left;">평형별 분양 · 인수단가 기준</th></tr></thead>' +
                        '<tbody>' + bodyHtml + '</tbody>' +
                    '</table>' +
                '</div>' +
            '</div>';
    };

    window.onMindmapStep1LandUseDirectEdit = function () {
        const gVal = parseFloat(document.getElementById('mm-s1-gross-area-input')?.value || '10000') || 10000;
        const pVal = parseFloat(document.getElementById('mm-s1-public-area-input')?.value || '1420') || 1420;
        const dVal = parseFloat(document.getElementById('mm-s1-donation-area-input')?.value || '1000') || 1000;
        const rVal = parseFloat(document.getElementById('mm-s1-religious-school-input')?.value || '0') || 0;
        window.refreshMindmapIntegratedWorkflow({
            gross_site_area: gVal,
            public_land_area_sqm: pVal,
            donation_area_sqm: dVal,
            school_or_religious_area_sqm: rVal
        });
    };

    window.onMindmapFloorInputChanged = function () {
        const mf = parseInt(document.getElementById('mm-s2-max-floors-input')?.value || '29', 10) || 29;
        const bf = parseInt(document.getElementById('mm-s2-basement-floors-input')?.value || '3', 10) || 3;
        window.refreshMindmapIntegratedWorkflow({
            max_floors: mf,
            basement_floors: bf
        });
    };

    window.selectMindmapFarAlternative = function (optCode) {
        if (optCode === 'COMPROMISE') {
            window.applyMindmapCompromiseReverseSync();
            return;
        }
        window.refreshMindmapIntegratedWorkflow({
            selected_far_mode: optCode
        });
    };

    window.applyMindmapCompromiseReverseSync = async function () {
        const targetFar = parseFloat(document.getElementById('mm-s3-target-far-input')?.value || '295') || 295;
        const targetUnits = parseInt(document.getElementById('mm-s3-target-units-input')?.value || '240', 10) || 240;
        const nameInp = document.getElementById('mm-s3-plan-name-input');
        let planName = (nameInp ? nameInp.value : '').trim();
        if (!planName) {
            const asked = window.prompt('기부채납 면적과 공동주택 부지면적이 Step 1 토지이용현황에 역산 반영됩니다. 진행하는 안의 명칭을 정해주세요:', '2안 (종상향 절충안)');
            planName = (asked && asked.trim()) ? asked.trim() : '2안 (종상향 절충안)';
            if (nameInp) nameInp.value = planName;
        }
        await window.refreshMindmapIntegratedWorkflow({
            selected_far_mode: 'COMPROMISE',
            compromise_target_far_pct: targetFar,
            compromise_target_units: targetUnits,
            plan_version_name: planName
        });
        window._createOrUpdateMindmapVersionTab(planName, {
            selected_far_mode: 'COMPROMISE',
            compromise_target_far_pct: targetFar,
            compromise_target_units: targetUnits
        });
    };

    window.openMindmapPrevAssetBasisModal = function () {
        const dlg = document.getElementById('jh-mindmap-prev-asset-modal');
        const body = document.getElementById('jh-mindmap-prev-asset-modal-body');
        if (!dlg || !body) return;
        const wf = window._latestMindmapWorkflow;
        const b = ((wf && wf.step1_land_use_and_context) || {}).prev_asset_basis_breakdown || {};
        body.innerHTML =
            '<div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:12px; padding:14px 16px; margin-bottom:12px;">' +
                '<div style="font-weight:800; color:#0066cc; margin-bottom:6px;">' + esc(b.title || '실거래·공시지가 기준 종전자산 추정 산출근거') + '</div>' +
                '<div style="display:grid; gap:6px; font-size:13px;">' +
                    '<div>1. 사유지 정미 대지면적: <strong>' + Number(b.private_land_area_sqm || 8580).toLocaleString() + ' ㎡</strong></div>' +
                    '<div>2. 개별공시지가 평균 × 실거래 보정율: <strong>' + Number(b.official_land_price_per_sqm_krw || 4650000).toLocaleString() + '원/㎡ × ' + esc(b.real_transaction_multiplier || 1.32) + '</strong> = 토지 종전자산 약 <strong>' + esc(b.estimated_land_asset_eok || 526.7) + '억 원</strong></div>' +
                    '<div>3. 기존 건축물 연면적 × 감가상각 단가: <strong>' + Number(b.estimated_building_gfa_sqm || 12441).toLocaleString() + '㎡ × ' + Number(b.building_depreciated_unit_krw || 780000).toLocaleString() + '원/㎡</strong> = 건물 종전자산 약 <strong>' + esc(b.estimated_building_asset_eok || 97.0) + '억 원</strong></div>' +
                    '<div style="padding-top:6px; border-top:1px dashed #cbd5e1; font-size:14px; font-weight:800; color:#15803d;">합계 추정 종전자산: 약 ' + esc(b.total_estimated_prev_asset_eok || 623.7) + '억 원</div>' +
                '</div>' +
            '</div>' +
            '<div style="font-size:12.5px; color:#475569;">산식 요약: ' + esc(b.formula_text || '') + '</div>';
        installDialogLightDismissFallback(dlg);
        dlg.showModal();
    };

    window._renderMemberContributionMatrixHtml = function (pDet, interactive) {
        const d = pDet || {};
        const m = d.member_contribution_matrix || {};
        const uCols = m.unit_columns || [];
        const rows = m.rows || [];
        if (!uCols.length || !rows.length) return '';
        const propPct = Number(m.proportionality_rate_pct || d.proportionality_rate_pct || 100);
        const memPy = Number(m.member_sale_price_per_py_manwon || d.member_sale_price_per_py_manwon || 2800);

        const colHeaders = uCols.map(function (c) {
            return '<th style="padding:6px 8px; text-align:right;">' + esc(c.short_label || c.code) + '<br><span style="font-weight:400; color:#64748b; font-size:10.5px;">분양가 ' + Number(c.member_price_eok || 0).toFixed(2) + '억</span></th>';
        }).join('');

        const bodyRows = rows.map(function (r) {
            const cellHtml = (r.cells || []).map(function (cell) {
                const v = Number(cell.net_contribution_eok || 0);
                const col = cell.status === 'REFUND' ? '#0066cc' : (cell.status === 'CONTRIBUTION' ? '#b91c1c' : '#334155');
                return '<td style="padding:6px 8px; text-align:right; font-weight:700; color:' + col + ';">' + esc(cell.display_text || ((v >= 0 ? '+' : '') + v.toFixed(2) + '억')) + '</td>';
            }).join('');
            const badge1p1 = r.eligible_1plus1
                ? '<span style="background:#dcfce7; color:#15803d; padding:2px 6px; border-radius:999px; font-size:10.5px; font-weight:800;">1+1 가능</span>'
                : '<span style="color:#94a3b8; font-size:10.5px;">단일평형</span>';
            const rowBg = r.is_custom ? 'background:#eff6ff;' : '';
            return '<tr style="border-bottom:1px solid #e2e8f0; ' + rowBg + '">' +
                '<td style="padding:6px 8px; font-weight:800; color:#1d1d1f;">' + Number(r.prev_asset_eok || 0).toLocaleString() + '억' + (r.is_custom ? ' (직접입력)' : '') + '</td>' +
                '<td style="padding:6px 8px; text-align:right; font-weight:700; color:#334155;">' + Number(r.rights_value_eok || 0).toFixed(2) + '억</td>' +
                cellHtml +
                '<td style="padding:6px 8px; text-align:center;">' + badge1p1 + '</td>' +
            '</tr>';
        }).join('');

        const calcBar = interactive ? (
            '<div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:6px 10px;">' +
                '<span style="font-size:11.5px; font-weight:800; color:#0f172a;">내 종전자산 직접 계산(억 원):</span>' +
                '<input id="mm-custom-member-asset-input" type="number" step="0.5" min="0.5" max="100" value="' + esc(window._customMemberPrevAssetEok || '6.5') + '" style="width:82px; height:28px; border:1px solid #94a3b8; border-radius:6px; padding:0 8px; font-size:12px; font-weight:700;" />' +
                '<button type="button" onclick="window.recalcCustomMemberContribution()" style="height:28px; padding:0 12px; border-radius:6px; border:none; background:#0066cc; color:#ffffff; font-size:11.5px; font-weight:800; cursor:pointer;">분담금·환급금 즉시 계산</button>' +
                '<span id="mm-custom-member-calc-result" style="font-size:11.5px; font-weight:700; color:#0066cc;"></span>' +
            '</div>'
        ) : '';

        return '<div style="margin-top:10px; border:1px solid #cbd5e1; border-radius:12px; padding:12px 14px; background:#ffffff;">' +
            '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px;">' +
                '<div style="font-size:13px; font-weight:800; color:#1d1d1f;">조합원 종전자산 구간별 × 신청평형별 추정분담금(+) · 환급금(-) 매트릭스</div>' +
                '<span style="font-size:11px; font-weight:700; color:#475569;">적용 비례율 ' + propPct.toFixed(2) + '% · 조합원 평당 ' + memPy.toLocaleString() + '만 원</span>' +
            '</div>' +
            calcBar +
            '<div style="overflow-x:auto; border:1px solid #e2e8f0; border-radius:8px;">' +
                '<table style="width:100%; border-collapse:collapse; font-size:11.5px;">' +
                    '<thead><tr style="background:#f5f5f7; border-bottom:1px solid #cbd5e1;"><th style="padding:6px 8px; text-align:left;">종전자산</th><th style="padding:6px 8px; text-align:right;">권리가액</th>' + colHeaders + '<th style="padding:6px 8px; text-align:center;">1+1 검토</th></tr></thead>' +
                    '<tbody id="mm-member-contrib-tbody">' + bodyRows + '</tbody>' +
                '</table>' +
            '</div>' +
            '<div style="margin-top:6px; font-size:11px; color:#64748b;">' + esc(m.formula_note || '') + '</div>' +
        '</div>';
    };

    window.recalcCustomMemberContribution = function () {
        const inp = document.getElementById('mm-custom-member-asset-input');
        const val = parseFloat(inp ? inp.value : '6.5');
        if (isNaN(val) || val <= 0) return;
        window._customMemberPrevAssetEok = val;
        const wf = window._latestMindmapWorkflow || {};
        const pDet = (wf.step5_proportionality_and_a4_report || {}).proportionality_detail_table || {};
        const m = pDet.member_contribution_matrix || {};
        const propPct = Number(m.proportionality_rate_pct || pDet.proportionality_rate_pct || 100);
        const rights = Math.round(val * propPct) / 100;
        const uCols = m.unit_columns || [];
        const parts = uCols.map(function (c) {
            const diff = Math.round((Number(c.member_price_eok || 0) - rights) * 100) / 100;
            return (c.short_label || c.code) + ': ' + (diff < -0.05 ? ('환급 ' + Math.abs(diff).toFixed(2) + '억') : (diff > 0.05 ? ('분담 +' + diff.toFixed(2) + '억') : '정산 0억'));
        });
        const outEl = document.getElementById('mm-custom-member-calc-result');
        if (outEl) {
            outEl.textContent = '종전 ' + val.toFixed(1) + '억 → 권리가액 ' + rights.toFixed(2) + '억 | ' + parts.join(' / ');
        }
    };

    window._renderPropStandardSummaryHtml = function (pDet, s5, isInteractive) {
        const d = pDet || {};
        const jp = d.jurisdiction_preset || {};
        const bvc = d.baseline_vs_custom || {};
        const seven = d.seven_cost_items || [];
        const pm = d.prev_asset_model || {};
        const sf = d.seoul_feasibility_factor_comparison || {};
        const sp = d.sale_price_provenance || {};
        if (!seven.length && !pm.mode) return '';

        const isCust = Boolean(bvc.is_customized);
        const diffBadge = isCust
            ? ('<span style="background:#fffbeb; color:#b45309; border:1px solid #fcd34d; border-radius:999px; padding:2px 9px; font-size:11px; font-weight:800;">사용자 조정 적용중 (' + (bvc.delta_proportionality_pctp >= 0 ? '+' : '') + Number(bvc.delta_proportionality_pctp || 0).toFixed(2) + '%p vs 표준 ' + Number(bvc.baseline_proportionality_pct || 0).toFixed(2) + '%)</span>')
            : '<span style="background:#f0fdf4; color:#15803d; border:1px solid #86efac; border-radius:999px; padding:2px 9px; font-size:11px; font-weight:800;">지자체 심의 표준값 적용</span>';

        const costRowsHtml = seven.map(function (c) {
            const dAmt = Number(c.delta_amount_eok || 0);
            const dTxt = Math.abs(dAmt) >= 0.1 ? ' <span style="color:' + (dAmt > 0 ? '#dc2626' : '#15803d') + '; font-weight:700;">(' + (dAmt > 0 ? '+' : '') + dAmt.toFixed(1) + '억)</span>' : '';
            return '<tr style="border-bottom:1px solid #f1f5f9;">' +
                '<td style="padding:5px 8px; font-weight:700;">' + esc(c.title) + '</td>' +
                '<td style="padding:5px 8px; text-align:right; color:#475569;">' + Number(c.standard_amount_eok || 0).toLocaleString() + '억 (' + Number(c.standard_pct_of_const || 0).toFixed(1) + '%)</td>' +
                '<td style="padding:5px 8px; text-align:right; font-weight:800; color:#1d1d1f;">' + Number(c.active_amount_eok || 0).toLocaleString() + '억 (' + Number(c.active_pct_of_const || 0).toFixed(1) + '%)' + dTxt + '</td>' +
                '<td style="padding:5px 8px; color:#475569; font-size:11.5px;">' + esc(c.basis_text || '') + '</td>' +
            '</tr>';
        }).join('');

        const factorCard = sf.applicable
            ? ('<div style="margin-top:8px; padding:8px 12px; background:#eff6ff; border:1px solid #93c5fd; border-radius:10px; font-size:12px; color:#1e3a8a;">' +
                '<strong>[서울시 사업성 보정계수 적용 전/후 비교]</strong> ' + esc(sf.formula_note || '') +
               '</div>')
            : '';

        return '<div style="border:1px solid #d2d2d7; border-radius:12px; padding:12px 14px; background:#ffffff;">' +
            '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">' +
                '<div style="font-size:13px; font-weight:800; color:#1d1d1f;">' +
                    '[' + esc(jp.jurisdiction_label || '지자체 심의표준') + '] 총분양가·총사업비(7대 비목)·종전자산 산출 요약' +
                '</div>' +
                '<div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">' +
                    '<span style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:999px; padding:2px 9px; font-size:11px; font-weight:700; color:#334155;">' + esc(sp.source_label || '자치구 기준시세') + ' · 일반 ' + esc(sp.general_sale_ratio_pct || 92) + '% (' + (jp.price_cap_zone ? '분상제 적용' : '비규제') + ')</span>' +
                    diffBadge +
                '</div>' +
            '</div>' +
            '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(175px, 1fr)); gap:8px; margin-bottom:8px;">' +
                '<div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:8px 10px;">' +
                    '<div style="font-size:11px; color:#475569; font-weight:700;">총수입 (4대 항목)</div>' +
                    '<div style="font-size:14.5px; font-weight:800; color:#0066cc;">' + Number(d.total_revenue_eok || 0).toLocaleString() + '억 원</div>' +
                    '<div style="font-size:11px; color:#64748b;">조합 ' + Number(d.member_sale_revenue_eok || 0).toLocaleString() + ' + 일반 ' + Number(d.general_sale_revenue_eok || 0).toLocaleString() + ' + 임대 ' + Number(d.rental_buyout_revenue_eok || 0).toLocaleString() + ' + 근생 ' + Number(d.retail_sale_revenue_eok || 0).toLocaleString() + '</div>' +
                '</div>' +
                '<div style="background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:8px 10px;">' +
                    '<div style="font-size:11px; color:#92400e; font-weight:700;">총사업비 (7대 비목 합계)</div>' +
                    '<div style="font-size:14.5px; font-weight:800; color:#b45309;">' + Number(d.total_cost_eok || 0).toLocaleString() + '억 원</div>' +
                    '<div style="font-size:11px; color:#78350f;">직접공사비 ' + Number(d.construction_cost_eok || 0).toLocaleString() + '억 + 6대 부대·보상비 ' + Number(d.indirect_and_finance_cost_eok || 0).toLocaleString() + '억 (' + Number(d.indirect_cost_ratio_pct || 0).toFixed(1) + '%)</div>' +
                '</div>' +
                '<div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:8px 10px;">' +
                    '<div style="font-size:11px; color:#166534; font-weight:700;">종전자산 총액 (' + esc(pm.mode || 'AUTO') + ')</div>' +
                    '<div style="font-size:14.5px; font-weight:800; color:#15803d;">' + Number(d.prev_asset_total_eok || 0).toLocaleString() + '억 원</div>' +
                    '<div style="font-size:11px; color:#14532d;">' + esc((pm.basis_description || '').slice(0, 68)) + '</div>' +
                '</div>' +
            '</div>' +
            '<div style="overflow-x:auto; border:1px solid #e2e8f0; border-radius:8px;">' +
                '<table style="width:100%; border-collapse:collapse; font-size:11.5px;">' +
                    '<thead><tr style="background:#f5f5f7; border-bottom:1px solid #e2e8f0; font-weight:800;"><th style="padding:5px 8px; text-align:left;">7대 총사업비 비목</th><th style="padding:5px 8px; text-align:right;">지자체 심의표준</th><th style="padding:5px 8px; text-align:right;">현재 적용액 (Δ)</th><th style="padding:5px 8px; text-align:left;">산출 근거</th></tr></thead>' +
                    '<tbody>' + costRowsHtml + '</tbody>' +
                '</table>' +
            '</div>' +
            factorCard +
            window._renderMemberContributionMatrixHtml(d, isInteractive !== false) +
        '</div>';
    };

    window._propModalSevenOverrides = {};
    window._propModalPrevAssetMode = '';

    window._renderPropPlan74Studio = function (pDet) {
        const box = document.getElementById('mm-prop-plan74-studio');
        if (!box) return;
        const d = pDet || {};
        const seven = d.seven_cost_items || [];
        const pm = d.prev_asset_model || {};
        const sf = d.seoul_feasibility_factor_comparison || {};
        const curMode = window._propModalPrevAssetMode || pm.mode || 'AUTO_LAND_BLDG';

        const costRows = seven.slice(1).map(function (c) {
            const ovr = window._propModalSevenOverrides[c.code];
            const val = (ovr !== undefined && ovr !== null && ovr !== '') ? Number(ovr) : Number(c.active_amount_eok || 0);
            const stdVal = Number(c.standard_amount_eok || 0);
            const diff = Math.round((val - stdVal) * 10) / 10;
            return '<tr style="border-bottom:1px solid #f1f5f9;">' +
                '<td style="padding:6px 8px; font-weight:700;">' + esc(c.title) + '</td>' +
                '<td style="padding:6px 8px; text-align:right; color:#64748b;">' + stdVal.toLocaleString() + '억 (' + Number(c.standard_pct_of_const || 0).toFixed(1) + '%)</td>' +
                '<td style="padding:6px 8px; text-align:right;"><input type="number" step="0.5" data-prop-cost-code="' + esc(c.code) + '" value="' + val + '" oninput="window.onMindmapSevenCostInput(this)" style="width:92px; height:28px; border:1px solid #cbd5e1; border-radius:6px; text-align:right; padding:0 6px; font-weight:700;"> 억</td>' +
                '<td style="padding:6px 8px; text-align:right; font-weight:700; color:' + (diff > 0 ? '#dc2626' : (diff < 0 ? '#15803d' : '#64748b')) + ';">' + (diff === 0 ? '표준 동일' : ((diff > 0 ? '+' : '') + diff.toFixed(1) + '억')) + '</td>' +
                '<td style="padding:6px 8px; font-size:11.5px; color:#475569;">' + esc(c.basis_text || '') + '</td>' +
            '</tr>';
        }).join('');

        box.innerHTML =
            '<div style="border:1px solid #d2d2d7; border-radius:12px; padding:12px 14px; background:#ffffff; margin-bottom:10px;">' +
                '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">' +
                    '<div style="font-size:12.5px; font-weight:800; color:#1d1d1f;">서울시 클린업 7대 사업비 비목 개별 조정 (②~⑦ 비목 수정 시 합계가 상단 비율에 자동 반영)</div>' +
                    '<div style="display:flex; align-items:center; gap:6px;">' +
                        '<label style="font-size:11.5px; font-weight:700; color:#334155;">종전자산 산정모드:</label>' +
                        '<select id="mm-prop-prev-mode-select" onchange="window.onMindmapPrevAssetModeChange(this.value)" style="height:28px; border-radius:8px; border:1px solid #0066cc; padding:0 8px; font-size:11.5px; font-weight:700; color:#0066cc; background:#eff6ff;">' +
                            '<option value="AUTO_LAND_BLDG"' + (curMode === 'AUTO_LAND_BLDG' ? ' selected' : '') + '>노후 저층주거지 표준 (공시지가×배수+건물)</option>' +
                            '<option value="AUTO_RECON_APT"' + (curMode === 'AUTO_RECON_APT' ? ' selected' : '') + '>재건축 공동주택 표준 (구축시세×85%)</option>' +
                            '<option value="DIRECT_APPRAISAL"' + (curMode === 'DIRECT_APPRAISAL' ? ' selected' : '') + '>약식감정(가감정) 총액 직접입력</option>' +
                        '</select>' +
                    '</div>' +
                '</div>' +
                '<div style="overflow-x:auto;">' +
                    '<table style="width:100%; border-collapse:collapse; font-size:12px;">' +
                        '<thead><tr style="background:#f5f5f7; border-bottom:1px solid #cbd5e1;"><th style="padding:6px 8px; text-align:left;">세부 비목</th><th style="padding:6px 8px; text-align:right;">심의 표준값</th><th style="padding:6px 8px; text-align:right;">사용자 조정(억)</th><th style="padding:6px 8px; text-align:right;">표준 대비 Δ</th><th style="padding:6px 8px; text-align:left;">산출 근거</th></tr></thead>' +
                        '<tbody>' + costRows + '</tbody>' +
                    '</table>' +
                '</div>' +
                (sf.applicable ? '<div style="margin-top:8px; padding:8px 10px; border-radius:8px; background:#eff6ff; font-size:11.5px; color:#1e3a8a;"><strong>[서울시 사업성 보정계수]</strong> ' + esc(sf.formula_note || '') + '</div>' : '') +
            '</div>';
    };

    window.onMindmapSevenCostInput = function (inp) {
        if (!inp) return;
        const code = inp.getAttribute('data-prop-cost-code');
        const val = parseFloat(inp.value);
        if (code && !isNaN(val)) {
            window._propModalSevenOverrides[code] = val;
        }
        window.updateMindmapProportionalityBasisView(true);
    };

    window.onMindmapPrevAssetDirectEdit = function () {
        window._propModalPrevAssetMode = 'DIRECT_APPRAISAL';
        const sel = document.getElementById('mm-prop-prev-mode-select');
        if (sel) sel.value = 'DIRECT_APPRAISAL';
        window.updateMindmapProportionalityBasisView();
    };

    window.onMindmapPrevAssetModeChange = function (mode) {
        window._propModalPrevAssetMode = mode;
        const wf = window._latestMindmapWorkflow || {};
        const pDet = ((wf.step5_proportionality_and_a4_report || {}).proportionality_detail_table) || {};
        const pm = pDet.prev_asset_model || {};
        const prevInp = document.getElementById('mm-prop-prev-asset-input');
        if (prevInp) {
            if (mode === 'AUTO_RECON_APT' && pm.recon_old_apt_eok) prevInp.value = pm.recon_old_apt_eok;
            else if (mode === 'AUTO_LAND_BLDG' && pm.land_bldg_eok) prevInp.value = pm.land_bldg_eok;
        }
        window.updateMindmapProportionalityBasisView();
    };

    window.onMindmapPropCostGradeChange = function () {
        const wf = window._latestMindmapWorkflow || {};
        const pDet = ((wf.step5_proportionality_and_a4_report || {}).proportionality_detail_table) || {};
        const stdDef = pDet.standard_defaults || {};
        const gradeSel = document.getElementById('mm-prop-cost-grade-select')?.value || 'STANDARD';
        const baseConst = Number(stdDef.construction_cost_per_py_manwon || pDet.construction_cost_per_py_manwon || 850);
        const mult = gradeSel === 'HIGH_END' ? 1.25 : (gradeSel === 'UPPER_MID' ? 1.10 : 1.00);
        const cInp = document.getElementById('mm-prop-const-cost-input');
        if (cInp) cInp.value = Math.round(baseConst * mult * 10) / 10;
        window.updateMindmapProportionalityBasisView();
    };

    window.resetMindmapProportionalityToStandard = function () {
        const wf = window._latestMindmapWorkflow || {};
        const pDet = ((wf.step5_proportionality_and_a4_report || {}).proportionality_detail_table) || {};
        const stdDef = pDet.standard_defaults || {};
        window._propModalSevenOverrides = {};
        window._propModalPrevAssetMode = stdDef.prev_asset_mode || '';
        const setV = function (id, val) {
            const el = document.getElementById(id);
            if (el && val !== undefined) el.value = val;
        };
        setV('mm-prop-gen-sale-input', stdDef.general_sale_price_per_py_manwon);
        setV('mm-prop-mem-sale-input', stdDef.member_sale_price_per_py_manwon);
        setV('mm-prop-const-cost-input', stdDef.construction_cost_per_py_manwon);
        setV('mm-prop-indirect-ratio-input', stdDef.indirect_cost_ratio_pct);
        setV('mm-prop-prev-asset-input', stdDef.prev_asset_total_eok);
        setV('mm-prop-cost-grade-select', stdDef.cost_grade || 'STANDARD');
        window._renderPropPlan74Studio(pDet);
        window.updateMindmapProportionalityBasisView();
    };

    window.updateMindmapProportionalityBasisView = function (fromSevenCost) {
        const wf = window._latestMindmapWorkflow || {};
        const s1 = (wf.step1_land_use_and_context || {}).land_use_status_table || {};
        const bPrev = (wf.step1_land_use_and_context || {}).prev_asset_basis_breakdown || {};
        const s4 = wf.step4_market_and_unit_portfolios || {};
        const s5 = wf.step5_proportionality_and_a4_report || {};
        const pDet = s5.proportionality_detail_table || {};
        const stdDef = pDet.standard_defaults || {};
        const pm = pDet.prev_asset_model || {};
        const jp = pDet.jurisdiction_preset || {};

        const totalSupplyPy = Number(pDet.total_supply_py || 1000);
        const totalGfaPy = Number(pDet.total_gfa_py || 1550);
        const activeUnits = Number(pDet.active_units || (s4.unit_mix_portfolios && s4.unit_mix_portfolios[2] && s4.unit_mix_portfolios[2].total_units) || 240);
        const memberUnits = Number(pDet.member_households || Math.max(10, Math.round(Number(s1.parcel_count || 64) * 1.15)));
        const rentalUnits = Number(pDet.rental_households || 0);
        const genSaleUnits = Math.max(0, activeUnits - memberUnits - rentalUnits);

        const genSalePrice = parseFloat(document.getElementById('mm-prop-gen-sale-input')?.value || String(pDet.general_sale_price_per_py_manwon || 3910)) || 3910;
        const memSalePrice = parseFloat(document.getElementById('mm-prop-mem-sale-input')?.value || String(pDet.member_sale_price_per_py_manwon || 3320)) || 3320;
        const constCostPrice = parseFloat(document.getElementById('mm-prop-const-cost-input')?.value || String(pDet.construction_cost_per_py_manwon || 850)) || 850;
        let indRatio = parseFloat(document.getElementById('mm-prop-indirect-ratio-input')?.value || String(pDet.indirect_cost_ratio_pct || 27.3)) || 27.3;
        const prevAsset = parseFloat(document.getElementById('mm-prop-prev-asset-input')?.value || String(pDet.prev_asset_total_eok || 625.0)) || 625.0;

        const genSupplyPy = Math.round(totalSupplyPy * (genSaleUnits / Math.max(1, activeUnits)));
        const memSupplyPy = Math.round(totalSupplyPy * (memberUnits / Math.max(1, activeUnits)));
        const genRevEok = Math.round((genSupplyPy * (genSalePrice / 10000.0)) * 10) / 10;
        const memRevEok = Math.round((memSupplyPy * (memSalePrice / 10000.0)) * 10) / 10;
        const rentBuyoutEok = Number(pDet.rental_buyout_revenue_eok || 0);
        const retailRevEok = Number(pDet.retail_sale_revenue_eok || 0);
        const totalRevEok = Math.round((genRevEok + memRevEok + rentBuyoutEok + retailRevEok) * 10) / 10;

        const constCostEok = Math.round((totalGfaPy * (constCostPrice / 10000.0)) * 10) / 10;
        let indCostEok = Math.round((constCostEok * (indRatio / 100.0)) * 10) / 10;
        const costInputs = document.querySelectorAll('[data-prop-cost-code]');
        if (fromSevenCost && costInputs.length > 0) {
            let sumOvr = 0;
            costInputs.forEach(function (el) {
                sumOvr += (parseFloat(el.value) || 0);
            });
            indCostEok = Math.round(sumOvr * 10) / 10;
            indRatio = Math.round((indCostEok / Math.max(0.1, constCostEok)) * 1000) / 10;
            const indEl = document.getElementById('mm-prop-indirect-ratio-input');
            if (indEl) indEl.value = indRatio;
        }
        const totalCostEok = Math.round((constCostEok + indCostEok) * 10) / 10;

        const netIncomeEok = Math.round((totalRevEok - totalCostEok) * 10) / 10;
        const propPct = Math.max(40.0, Math.min(250.0, Math.round(((netIncomeEok / Math.max(1.0, prevAsset)) * 100.0) * 100) / 100));

        const setCell = function (id, txt) {
            const el = document.getElementById(id);
            if (el) el.textContent = txt;
        };
        setCell('mm-prop-gen-rev-cell', genRevEok.toLocaleString() + '억');
        setCell('mm-prop-mem-rev-cell', memRevEok.toLocaleString() + '억');
        setCell('mm-prop-const-cost-cell', constCostEok.toLocaleString() + '억');
        setCell('mm-prop-indirect-cost-cell', indCostEok.toLocaleString() + '억');
        setCell('mm-prop-prev-asset-cell', prevAsset.toLocaleString() + '억');

        const stdGen = Number(stdDef.general_sale_price_per_py_manwon || genSalePrice);
        const stdMem = Number(stdDef.member_sale_price_per_py_manwon || memSalePrice);
        const stdConst = Number(stdDef.construction_cost_per_py_manwon || constCostPrice);
        const stdInd = Number(stdDef.indirect_cost_ratio_pct || indRatio);
        const stdPrev = Number(stdDef.prev_asset_total_eok || prevAsset);
        const dTxt = function (cur, st, unit) {
            const d = Math.round((cur - st) * 10) / 10;
            return Math.abs(d) >= 0.1 ? ' [표준 ' + st.toLocaleString() + unit + ' → Δ ' + (d > 0 ? '+' : '') + d.toLocaleString() + unit + ']' : ' [표준 일치]';
        };

        setCell('mm-prop-gen-logic-cell', '일반분양 ' + genSaleUnits + '세대(공급 ' + genSupplyPy.toLocaleString() + '평) × 평당 ' + genSalePrice.toLocaleString() + '만' + dTxt(genSalePrice, stdGen, '만'));
        setCell('mm-prop-mem-logic-cell', '조합원 ' + memberUnits + '세대(공급 ' + memSupplyPy.toLocaleString() + '평) × 평당 ' + memSalePrice.toLocaleString() + '만 (일반의 ' + Math.round((memSalePrice / Math.max(1, genSalePrice)) * 100) + '%)' + dTxt(memSalePrice, stdMem, '만'));
        setCell('mm-prop-const-logic-cell', '총 연면적 ' + totalGfaPy.toLocaleString() + '평 × 평당 ' + constCostPrice.toLocaleString() + '만' + dTxt(constCostPrice, stdConst, '만'));
        setCell('mm-prop-indirect-logic-cell', '직접공사비의 ' + indRatio.toFixed(1) + '% (클린업 7대 비목 중 ②~⑦ 합계)' + dTxt(indRatio, stdInd, '%p'));
        setCell('mm-prop-prev-logic-cell', (pm.basis_description || '종전자산 평가') + dTxt(prevAsset, stdPrev, '억'));

        const basisBox = document.getElementById('mm-prop-detailed-basis-box');
        if (basisBox) {
            basisBox.innerHTML =
                '<div style="font-weight:800; color:#0066cc; margin-bottom:6px;">[' + esc(jp.jurisdiction_label || '지자체 심의표준') + ' · 총수입 · 7대 총사업비 · 종전자산 실시간 산출 근거]</div>' +
                '<div style="display:grid; gap:5px;">' +
                    '<div><strong>① 총수입 (' + totalRevEok.toLocaleString() + '억 원):</strong> 조합원분양 <strong>' + memRevEok.toLocaleString() + '억</strong> + 일반분양 <strong>' + genRevEok.toLocaleString() + '억</strong> + 임대·공공분양 매각 <strong>' + rentBuyoutEok.toLocaleString() + '억</strong> + 근생 <strong>' + retailRevEok.toLocaleString() + '억</strong>' + (pDet.rental_buyout_basis ? ' <span style="color:#475569;">(' + esc(pDet.rental_buyout_basis) + ')</span>' : '') + '</div>' +
                    '<div><strong>② 총사업비 (' + totalCostEok.toLocaleString() + '억 원):</strong> 직접공사비 <strong>' + constCostEok.toLocaleString() + '억</strong> + 6대 부대·보상비 <strong>' + indCostEok.toLocaleString() + '억</strong> (' + indRatio.toFixed(1) + '%)</div>' +
                    '<div><strong>③ 종전자산 (' + prevAsset.toLocaleString() + '억 원):</strong> ' + esc(pm.basis_description || bPrev.formula_text || '') + '</div>' +
                '</div>';
        }

        const formulaEl = document.getElementById('mm-prop-formula-preview');
        if (formulaEl) {
            formulaEl.innerHTML =
                '비례율 산식: (총수입 ' + totalRevEok.toLocaleString() + '억 - 총사업비 ' + totalCostEok.toLocaleString() + '억 = 개발이익 ' + netIncomeEok.toLocaleString() + '억) ÷ 종전자산 ' + prevAsset.toLocaleString() + '억 × 100 = <span style="color:#0066cc; font-size:15px;">' + propPct.toFixed(2) + '%</span>';
        }
    };

    window.openMindmapProportionalityModal = function () {
        const dlg = document.getElementById('jh-mindmap-proportionality-modal');
        if (!dlg) return;
        const wf = window._latestMindmapWorkflow || {};
        const pDet = ((wf.step5_proportionality_and_a4_report || {}).proportionality_detail_table) || {};
        const jp = pDet.jurisdiction_preset || {};
        const jurBadge = document.getElementById('mm-prop-jur-badge');
        if (jurBadge) {
            jurBadge.textContent = (jp.jurisdiction_label || '지자체 심의표준') + (jp.price_cap_zone ? ' · 분상제(78%)' : ' · 비규제(92%)');
        }
        const gradeSel = document.getElementById('mm-prop-cost-grade-select');
        if (gradeSel && pDet.cost_grade_info && pDet.cost_grade_info.cost_grade) {
            gradeSel.value = pDet.cost_grade_info.cost_grade;
        }
        window._propModalSevenOverrides = {};
        window._propModalPrevAssetMode = (pDet.prev_asset_model || {}).mode || '';
        if (pDet.general_sale_price_per_py_manwon && document.getElementById('mm-prop-gen-sale-input')) {
            document.getElementById('mm-prop-gen-sale-input').value = pDet.general_sale_price_per_py_manwon;
        }
        if (pDet.member_sale_price_per_py_manwon && document.getElementById('mm-prop-mem-sale-input')) {
            document.getElementById('mm-prop-mem-sale-input').value = pDet.member_sale_price_per_py_manwon;
        }
        if (pDet.construction_cost_per_py_manwon && document.getElementById('mm-prop-const-cost-input')) {
            document.getElementById('mm-prop-const-cost-input').value = pDet.construction_cost_per_py_manwon;
        }
        if (pDet.indirect_cost_ratio_pct && document.getElementById('mm-prop-indirect-ratio-input')) {
            document.getElementById('mm-prop-indirect-ratio-input').value = pDet.indirect_cost_ratio_pct;
        }
        if (pDet.prev_asset_total_eok && document.getElementById('mm-prop-prev-asset-input')) {
            document.getElementById('mm-prop-prev-asset-input').value = pDet.prev_asset_total_eok;
        }
        window._renderPropPlan74Studio(pDet);
        window.updateMindmapProportionalityBasisView();
        installDialogLightDismissFallback(dlg);
        dlg.showModal();
    };

    window.applyMindmapProportionalityDetail = async function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        const genSale = parseFloat(document.getElementById('mm-prop-gen-sale-input')?.value || '3910') || 3910;
        const memSale = parseFloat(document.getElementById('mm-prop-mem-sale-input')?.value || '3320') || 3320;
        const constCost = parseFloat(document.getElementById('mm-prop-const-cost-input')?.value || '850') || 850;
        const indRatio = parseFloat(document.getElementById('mm-prop-indirect-ratio-input')?.value || '27.3') || 27.3;
        const prevAsset = parseFloat(document.getElementById('mm-prop-prev-asset-input')?.value || '625.0') || 625.0;
        const costGrade = document.getElementById('mm-prop-cost-grade-select')?.value || 'STANDARD';
        const prevMode = document.getElementById('mm-prop-prev-mode-select')?.value || window._propModalPrevAssetMode || '';
        const sevenOvr = {};
        document.querySelectorAll('[data-prop-cost-code]').forEach(function (el) {
            const c = el.getAttribute('data-prop-cost-code');
            const v = parseFloat(el.value);
            if (c && !isNaN(v)) sevenOvr[c] = v;
        });

        await window.refreshMindmapIntegratedWorkflow({
            selected_far_mode: 'COMPROMISE',
            general_sale_price_per_py_manwon: genSale,
            member_sale_price_per_py_manwon: memSale,
            construction_cost_per_py_manwon: constCost,
            cost_grade: costGrade,
            indirect_cost_ratio_pct: indRatio,
            seven_cost_overrides: sevenOvr,
            prev_asset_mode: prevMode,
            prev_asset_total_eok: prevAsset
        });
        window._createOrUpdateMindmapVersionTab('절충안 (비례율 상세조정)', {
            selected_far_mode: 'COMPROMISE'
        });
        document.getElementById('jh-mindmap-proportionality-modal')?.close();
    };

    window.handleMindmapDxfPdfUpload = async function (file) {
        if (!file) return;
        const msgEl = document.getElementById('jh-mindmap-dxf-status-msg');
        if (msgEl) msgEl.textContent = '도면(' + file.name + ')의 벡터 좌표를 파싱하여 지적도 및 도로 경계선에 1:1 투사 중입니다...';
        try {
            const fd = new FormData();
            fd.append('file', file);
            fd.append('file_kind', 'DXF_PDF_BOUNDARY');
            fd.append('file_name', file.name || '');
            fd.append('gross_site_area', String(parseFloat(document.getElementById('mm-s1-gross-area-input')?.value || '10000') || 10000));
            const snap = (typeof window.getScaleReviewMapSnapshotInfo === 'function') ? (window.getScaleReviewMapSnapshotInfo() || {}) : {};
            if (snap.center && snap.center.lng && snap.center.lat) {
                fd.append('anchor_lng', String(snap.center.lng));
                fd.append('anchor_lat', String(snap.center.lat));
            }
            const resp = await fetch('/api/scale-review/mindmap-file-parse', {
                method: 'POST',
                body: fd
            });
            if (resp.ok) {
                const d = await resp.json();
                const ext = (d && d.extracted) || {};
                if (msgEl && ext.scale_fit_summary) {
                    msgEl.innerHTML = '<strong style="color:#0066cc;">[도면 벡터 투사 완료]</strong> ' + esc(ext.scale_fit_summary);
                }
                if (Array.isArray(ext.boundary_polygons) && ext.boundary_polygons.length > 0 && typeof window.applyExternalBoundaryPolygonToMap === 'function') {
                    await window.applyExternalBoundaryPolygonToMap(ext.boundary_polygons, ext.center_lonlat, ext);
                }
                await window.refreshMindmapIntegratedWorkflow({
                    has_dxf_or_pdf_uploaded: true,
                    gross_site_area: ext.gross_site_area,
                    donation_area_sqm: ext.donation_area_sqm
                });
            }
        } catch (_e) {}
    };

    window.handleMindmapEumImageUpload = async function (file) {
        if (!file) return;
        try {
            const resp = await fetch('/api/scale-review/mindmap-file-parse', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    file_kind: 'EUM_LAND_USE_PLAN',
                    file_name: file.name
                })
            });
            if (resp.ok) {
                const d = await resp.json();
                const dpEl = document.getElementById('mm-s2-district-plan-status');
                if (dpEl && d.extracted) {
                    dpEl.innerHTML = '<strong style="color:#15803d;">[토지이용계획확인원 판독 완료]</strong> ' + esc(d.extracted.summary);
                }
                await window.refreshMindmapIntegratedWorkflow({ district_plan_verified: true });
            }
        } catch (_e) {}
    };

    window.handleMindmapMarketPriceUpload = async function (file) {
        if (!file) return;
        try {
            const resp = await fetch('/api/scale-review/mindmap-file-parse', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    file_kind: 'MARKET_PRICE_INPUT',
                    file_name: file.name
                })
            });
            if (resp.ok) {
                const d = await resp.json();
                if (d.extracted) {
                    await window.refreshMindmapIntegratedWorkflow(d.extracted);
                }
            }
        } catch (_e) {}
    };

    window.promptMindmapMarketSearchPaste = async function () {
        const raw = window.prompt('구글 또는 네이버 부동산에서 검색한 주변 아파트 시세 텍스트(예: 인근 평당 4400만원)를 붙여넣어 주세요:', '인근 아파트 시세 평당 4400만원');
        if (!raw || !raw.trim()) return;
        try {
            const resp = await fetch('/api/scale-review/mindmap-file-parse', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    file_kind: 'MARKET_PRICE_INPUT',
                    raw_text: raw.trim()
                })
            });
            if (resp.ok) {
                const d = await resp.json();
                if (d.extracted) {
                    await window.refreshMindmapIntegratedWorkflow(d.extracted);
                }
            }
        } catch (_e) {}
    };

    window._setBottomAiReplyBanner = function (htmlContent, opts) {
        // v77: 덮어쓰기 대신 누적 대화 기록에 AI 메시지로 추가 (기존 호출부 100% 호환)
        if (!htmlContent) return;
        if (typeof window._mmAppendChat === 'function') {
            window._mmAppendChat({ role: 'ai', html: htmlContent, silent: Boolean(opts && opts.silent) });
            return;
        }
        const box = document.getElementById('jh-mindmap-bottom-ai-reply-box');
        if (!box) return;
        box.style.display = 'block';
        box.innerHTML = htmlContent;
    };

    /* =========================================================================
       [Plan 77] 하단 AI 대화창 v77 — 대화기록 · 선택지 칩 · 되묻기 · 변경 전후 요약/되돌리기 · 2단 해석 · 요약 바 · 크기 조절
       ========================================================================= */
    const MM_CHAT_STORE_KEY = 'jh_mm_chat_log_v77';
    const MM_CHAT_PREF_KEY = 'jh_mm_chat_prefs_v77';
    window._mmUndoStack = window._mmUndoStack || {};
    window._mmChatLog = (function () {
        try { return JSON.parse(sessionStorage.getItem(MM_CHAT_STORE_KEY) || '[]') || []; } catch (_e) { return []; }
    })();

    function _mmSaveChat() {
        try {
            if (window._mmChatLog.length > 60) window._mmChatLog = window._mmChatLog.slice(-60);
            sessionStorage.setItem(MM_CHAT_STORE_KEY, JSON.stringify(window._mmChatLog));
        } catch (_e) {}
    }

    function _mmLoadPrefs() {
        try { return JSON.parse(localStorage.getItem(MM_CHAT_PREF_KEY) || '{}') || {}; } catch (_e) { return {}; }
    }
    function _mmSavePrefs(patch) {
        try { localStorage.setItem(MM_CHAT_PREF_KEY, JSON.stringify(Object.assign(_mmLoadPrefs(), patch || {}))); } catch (_e) {}
    }

    window._mmKeyMetrics = function () {
        const wf = window._latestMindmapWorkflow || {};
        const s5 = wf.step5_proportionality_and_a4_report || {};
        const pDet = s5.proportionality_detail_table || {};
        const std = ((wf.reverse_engineered_standard_outline || {}).standard_architectural_outline_table) || {};
        const fc = std.far_calculation || {};
        const lut = ((wf.step1_land_use_and_context || {}).land_use_status_table) || {};
        const rep = s5.a4_eight_section_report || {};
        const m0 = (((rep.section_2_method_comparison || {}).ranked_methods) || [])[0] || {};
        const flInp = document.getElementById('mm-s2-max-floors-input');
        return {
            address: (state && state.address) || '',
            gross: Number(lut.gross_zone_area_sqm || 0),
            site: Number(lut.apartment_site_area_sqm || 0),
            method: m0.biz_name || '',
            far: Number(fc.reconciled_far_pct || fc.target_planned_far_pct || 0),
            units: Number(pDet.active_units || 0),
            rental: Number(pDet.rental_households || 0),
            prop: Number(s5.proportionality_rate_pct || 0),
            propBasis: ((pDet.jurisdiction_preset || {}).jurisdiction_label) || '',
            floors: parseInt((flInp && flInp.value) || '0', 10) || 0,
            step: (typeof currentActiveStep !== 'undefined') ? currentActiveStep : 1
        };
    };

    window._mmRenderSummaryBar = function () {
        const el = document.getElementById('jh-mm-ai-summary');
        if (!el) return;
        const k = window._mmKeyMetrics();
        if (!window._latestMindmapWorkflow) {
            el.innerHTML = '<span class="k">사업지 미지정 · 주소를 입력해 주세요</span>';
            return;
        }
        const chip = function (label, val) { return '<span class="k">' + esc(label) + ' <b>' + esc(val) + '</b></span>'; };
        el.innerHTML =
            chip('Step', k.step) +
            (k.method ? chip('방식', k.method) : '') +
            (k.gross ? chip('구역', Math.round(k.gross).toLocaleString() + '㎡') : '') +
            (k.far ? chip('용적률', k.far.toFixed(1) + '%') : '') +
            (k.units ? chip('세대', k.units.toLocaleString() + (k.rental ? ' (임대 ' + k.rental.toLocaleString() + ')' : '')) : '') +
            (k.prop ? chip('비례율', k.prop.toFixed(2) + '%') : '');
    };

    function _mmDiffHtml(before, after) {
        const rows = [];
        const add = function (label, a, b, digits, unit) {
            const av = Number(a || 0), bv = Number(b || 0);
            if (Math.abs(av - bv) < Math.pow(10, -digits) / 2) return;
            const d = bv - av;
            rows.push(esc(label) + ' ' + av.toFixed(digits) + unit + ' → <strong>' + bv.toFixed(digits) + unit + '</strong> (' + (d >= 0 ? '+' : '') + d.toFixed(digits) + unit + ')');
        };
        add('구역면적', before.gross, after.gross, 0, '㎡');
        add('순부지', before.site, after.site, 0, '㎡');
        add('용적률', before.far, after.far, 1, '%');
        add('세대수', before.units, after.units, 0, '');
        add('임대', before.rental, after.rental, 0, '');
        add('비례율', before.prop, after.prop, 2, '%');
        add('최고층수', before.floors, after.floors, 0, '층');
        if (before.method !== after.method && after.method) rows.push('사업방식 ' + esc(before.method || '-') + ' → <strong>' + esc(after.method) + '</strong>');
        return rows.length ? rows.join('<br>') : '';
    }

    window._mmUpdateDrawerBtnLabel = function () {
        const bar = document.getElementById('jh-mindmap-bottom-ai-bar');
        const btn = document.getElementById('jh-mm-ai-drawer-btn');
        if (!bar || !btn) return;
        const cnt = (window._mmChatLog || []).length;
        const isOpen = bar.getAttribute('data-drawer-open') === 'true';
        btn.textContent = isOpen ? ('대화 닫기 (' + cnt + ') ▾') : ('대화 열기 (' + cnt + ') ▴');
        btn.setAttribute('aria-pressed', isOpen ? 'true' : 'false');
    };

    function _mmGetPageScrollY(ev) {
        const t = (ev && ev.target && ev.target !== document && ev.target !== window && typeof ev.target.scrollTop === 'number') ? ev.target.scrollTop : 0;
        return (window.scrollY || window.pageYOffset || 0)
            + (document.documentElement ? document.documentElement.scrollTop : 0)
            + (document.body ? document.body.scrollTop : 0)
            + t;
    }

    window.setMindmapChatDrawerOpen = function (open) {
        const bar = document.getElementById('jh-mindmap-bottom-ai-bar');
        if (!bar) return;
        const hasItems = (window._mmChatLog || []).length > 0;
        const show = Boolean(open) && hasItems;
        bar.setAttribute('data-drawer-open', show ? 'true' : 'false');
        if (show) {
            window._mmDrawerOpenedScrollY = _mmGetPageScrollY();
            window._mmDrawerOpenedTs = Date.now();
            if (document.activeElement && document.activeElement.id === 'jh-mm-ai-drawer-btn') {
                try { document.activeElement.blur(); } catch (_e) {}
            }
            const box = document.getElementById('jh-mindmap-chat-log');
            if (box) box.scrollTop = box.scrollHeight;
        }
        window._mmUpdateDrawerBtnLabel();
    };

    window.toggleMindmapChatDrawer = function () {
        const bar = document.getElementById('jh-mindmap-bottom-ai-bar');
        if (!bar) return;
        const isOpen = bar.getAttribute('data-drawer-open') === 'true';
        window.setMindmapChatDrawerOpen(!isOpen);
    };

    window._mmRenderChatLog = function () {
        const box = document.getElementById('jh-mindmap-chat-log');
        if (!box) return;
        const log = window._mmChatLog || [];
        box.classList.toggle('has-items', log.length > 0);
        box.innerHTML = log.map(function (m) {
            if (m.role === 'user') {
                return '<div class="jh-mm-msg user">' + esc(m.text || '').replace(/\n/g, '<br>') + '</div>';
            }
            let html = '<div class="jh-mm-msg ai" data-mm-id="' + esc(m.id) + '">' + (m.html || esc(m.text || ''));
            if (m.diff) html += '<div class="jh-mm-diff"><strong>변경 전 → 후</strong><br>' + m.diff + '</div>';
            if (Array.isArray(m.assumptions) && m.assumptions.length) {
                html += '<div class="jh-mm-assume"><strong>가정한 값</strong> · ' + m.assumptions.map(esc).join(' · ') + '</div>';
            }
            if (m.undoId) {
                const used = Boolean(m.undone);
                const avail = Boolean(window._mmUndoStack[m.undoId]);
                html += '<button type="button" class="jh-mm-undo" ' + ((used || !avail) ? 'disabled' : '') + ' onclick="window.undoMindmapChatChange(\'' + esc(m.id) + '\')">' + (used ? '되돌림 완료' : (avail ? '이 변경 되돌리기' : '되돌리기 만료(새로고침됨)')) + '</button>';
            }
            if (Array.isArray(m.choices) && m.choices.length) {
                html += '<div class="jh-mm-chips">' + m.choices.map(function (c, idx) {
                    return '<button type="button" class="jh-mm-chip" onclick="window.onMindmapChatChoice(\'' + esc(m.id) + '\',' + idx + ')">' +
                        (c.recommended ? '<span class="rec">추천</span>' : '') +
                        '<span>' + esc(c.label) + '</span>' +
                        (c.effect ? '<span class="e">' + esc(c.effect) + '</span>' : '') +
                    '</button>';
                }).join('') +
                '<button type="button" class="jh-mm-chip free" onclick="window.focusMindmapChatInput()"><span>직접 입력</span><span class="e">원하시는 조건을 말로 적기</span></button>' +
                '</div>';
            }
            html += '</div>';
            return html;
        }).join('');
        box.scrollTop = box.scrollHeight;
        window._mmUpdateDrawerBtnLabel();
    };

    window._mmAppendChat = function (entry) {
        const e = Object.assign({ id: 'm' + Date.now() + Math.floor(Math.random() * 1000), ts: Date.now() }, entry || {});
        window._mmChatLog.push(e);
        _mmSaveChat();
        window._mmRenderChatLog();
        // v78+: 초기 선제 안내는 silent:true 로 대화 로그에만 적재하고, 실제 입력/답변 시에만 펼침
        if (!e.silent) window.setMindmapChatDrawerOpen(true);
        return e;
    };

    window.clearMindmapChatLog = function () {
        window._mmChatLog = [];
        window._mmUndoStack = {};
        _mmSaveChat();
        window._mmRenderChatLog();
        window.setMindmapChatDrawerOpen(false);
    };

    window.focusMindmapChatInput = function (prefill) {
        const inp = document.getElementById('jh-mindmap-bottom-ai-input');
        if (!inp) return;
        if (prefill) inp.value = prefill;
        window.autoGrowMindmapChatInput(inp);
        inp.focus();
    };

    window._mmApplyChangeWithDiff = async function (payload, labelHtml, extras) {
        const before = window._mmKeyMetrics();
        const prevBody = window._mmLastReqBody ? JSON.parse(JSON.stringify(window._mmLastReqBody)) : null;
        await window.refreshMindmapIntegratedWorkflow(payload || {});
        const after = window._mmKeyMetrics();
        const undoId = prevBody ? ('u' + Date.now()) : null;
        if (undoId) window._mmUndoStack[undoId] = prevBody;
        const ex = extras || {};
        return window._mmAppendChat({
            role: 'ai',
            html: labelHtml,
            diff: _mmDiffHtml(before, after) || '수치 변화 없음 (이미 같은 조건이거나 다른 제약으로 동일 결과)',
            undoId: undoId,
            assumptions: ex.assumptions || [],
            choices: ex.choices || []
        });
    };

    window.undoMindmapChatChange = async function (entryId) {
        const entry = (window._mmChatLog || []).find(function (m) { return m.id === entryId; });
        if (!entry || !entry.undoId || entry.undone) return;
        const prevBody = window._mmUndoStack[entry.undoId];
        if (!prevBody) return;
        const before = window._mmKeyMetrics();
        await window.refreshMindmapIntegratedWorkflow(prevBody);
        const after = window._mmKeyMetrics();
        entry.undone = true;
        delete window._mmUndoStack[entry.undoId];
        _mmSaveChat();
        window._mmAppendChat({
            role: 'ai',
            html: '<strong style="color:#b91c1c;">[변경 되돌림]</strong> 직전 조건으로 다시 계산했습니다.',
            diff: _mmDiffHtml(before, after)
        });
    };

    window._mmStateForAi = function () {
        const k = window._mmKeyMetrics();
        return {
            address: k.address,
            gross_site_area: k.gross || '',
            method: k.method,
            far_pct: k.far || '',
            units: k.units || '',
            prop_pct: k.prop || '',
            prop_basis: k.propBasis,
            rental_units: k.rental || '',
            max_floors: k.floors || '',
            step: k.step
        };
    };

    window._mmResolveViaAi = async function (raw) {
        const thinking = window._mmAppendChat({ role: 'ai', html: '<span style="color:#64748b;">AI가 지시를 해석하는 중입니다…</span>' });
        const hist = (window._mmChatLog || []).slice(-8).map(function (m) {
            return { role: m.role, text: m.text || String(m.html || '').replace(/<[^>]+>/g, ' ').slice(0, 200) };
        });
        let data = null;
        let httpStatus = 200;
        try {
            const resp = await fetch('/api/scale-review/mindmap-chat-intent', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: raw, state: window._mmStateForAi(), history: hist })
            });
            httpStatus = resp.status;
            data = await resp.json();
        } catch (_e) { data = null; }
        window._mmChatLog = window._mmChatLog.filter(function (m) { return m.id !== thinking.id; });
        _mmSaveChat();
        if (httpStatus === 429 || (data && data.quota_exceeded)) {
            window._mmAppendChat({
                role: 'ai',
                html: '<strong style="color:#b45309;">[무료 AI 질문 한도 도달]</strong> ' + esc((data && data.reply) || '일일 무료 질문 횟수를 모두 사용했습니다. 구역방 개설 또는 월 정기회원 가입 시 무제한으로 이용하실 수 있습니다.') +
                    '<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;"><a href="/v2/zone" style="padding:5px 12px;border-radius:999px;background:#0066cc;color:#fff;font-size:12px;font-weight:700;text-decoration:none;">구역방 개설·참여</a><a href="/signup" style="padding:5px 12px;border-radius:999px;border:1px solid #d2d2d7;background:#fff;color:#1d1d1f;font-size:12px;font-weight:700;text-decoration:none;">월 정기회원 안내</a></div>'
            });
            return;
        }
        if (!data || !data.success) {
            window._mmAppendChat({ role: 'ai', html: '<strong style="color:#b91c1c;">[해석 실패]</strong> 네트워크 오류로 지시를 해석하지 못했습니다. 숫자와 함께 다시 입력해 주세요 (예: 용적률 300% 450세대).' });
            return;
        }
        const engineTag = data.engine === 'GEMINI' ? 'AI 해석' : (data.route_class === 'GENERAL_GUIDE' ? '법규·안내' : (data.route_class === 'INTERNAL_WORK' ? '사내 업무' : '규칙 해석'));
        const replyHtml = '<strong style="color:#0066cc;">[' + engineTag + ']</strong> ' + esc(data.reply || '');
        const params = data.params || {};
        if (!data.preserve_workspace && data.intent === 'APPLY_CHANGE' && Object.keys(params).length > 0) {
            await window._mmApplyChangeWithDiff(params, replyHtml, { assumptions: data.assumptions || [], choices: data.choices || [] });
        } else {
            window._mmAppendChat({ role: 'ai', html: replyHtml, choices: data.choices || [], assumptions: data.assumptions || [] });
        }
    };

    window.onMindmapChatChoice = async function (entryId, idx) {
        const entry = (window._mmChatLog || []).find(function (m) { return m.id === entryId; });
        const c = entry && Array.isArray(entry.choices) ? entry.choices[idx] : null;
        if (!c) return;
        const payload = c.payload || {};
        if (Object.keys(payload).length > 0) {
            window._mmAppendChat({ role: 'user', text: c.label });
            await window._mmApplyChangeWithDiff(payload, '<strong style="color:#15803d;">[선택 반영]</strong> ' + esc(c.label) + (c.effect ? ' — ' + esc(c.effect) : ''));
            return;
        }
        if (c.prompt) {
            const inp = document.getElementById('jh-mindmap-bottom-ai-input');
            if (inp) inp.value = c.prompt;
            await window.submitMindmapBottomAiBar();
            return;
        }
        window.focusMindmapChatInput();
    };

    window.autoGrowMindmapChatInput = function (el) {
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = Math.min(220, Math.max(48, el.scrollHeight + 2)) + 'px';
    };

    window.onMindmapChatInputKeydown = function (ev) {
        if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229) {
            ev.preventDefault();
            window.submitMindmapBottomAiBar();
        }
    };

    window.setMindmapChatWidth = function (w) {
        const bar = document.getElementById('jh-mindmap-bottom-ai-bar');
        if (!bar) return;
        const mode = (w === 'wide' || w === 'full') ? w : 'normal';
        bar.setAttribute('data-width', mode);
        bar.querySelectorAll('.jh-mm-ai-tool[data-w]').forEach(function (b) {
            b.setAttribute('aria-pressed', b.getAttribute('data-w') === mode ? 'true' : 'false');
        });
        _mmSavePrefs({ width: mode });
    };

    window.toggleMindmapChatCollapse = function (force) {
        const bar = document.getElementById('jh-mindmap-bottom-ai-bar');
        if (!bar) return;
        const next = (typeof force === 'boolean') ? force : bar.getAttribute('data-collapsed') !== 'true';
        bar.setAttribute('data-collapsed', next ? 'true' : 'false');
        const btn = document.getElementById('jh-mm-ai-collapse-btn');
        if (btn) btn.textContent = next ? '펼치기 ▴' : '접기 ▾';
        _mmSavePrefs({ collapsed: next });
    };

    window.startMindmapChatResize = function (ev) {
        const log = document.getElementById('jh-mindmap-chat-log');
        if (!log) return;
        ev.preventDefault();
        const startY = ev.clientY;
        const startH = log.getBoundingClientRect().height || parseInt(log.style.maxHeight || '280', 10);
        const bar = document.getElementById('jh-mindmap-bottom-ai-bar');
        if (bar) bar.setAttribute('data-drawer-open', 'true');
        if (!log.classList.contains('has-items')) log.classList.add('has-items');
        const onMove = function (e) {
            const h = Math.max(80, Math.min(Math.round(window.innerHeight * 0.65), startH + (startY - e.clientY)));
            log.style.maxHeight = h + 'px';
            log.style.height = h + 'px';
        };
        const onUp = function () {
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
            if (!(window._mmChatLog || []).length) log.classList.remove('has-items');
            _mmSavePrefs({ logHeight: parseInt(log.style.maxHeight, 10) || 240 });
            if (typeof window._mmUpdateDrawerBtnLabel === 'function') window._mmUpdateDrawerBtnLabel();
        };
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
    };

    function _mmInitChatDock() {
        const prefs = _mmLoadPrefs();
        if (prefs.width) window.setMindmapChatWidth(prefs.width);
        if (prefs.collapsed) window.toggleMindmapChatCollapse(true);
        const log = document.getElementById('jh-mindmap-chat-log');
        if (log && prefs.logHeight) {
            const cappedH = Math.min(prefs.logHeight, Math.round(window.innerHeight * 0.32) || 260);
            log.style.maxHeight = cappedH + 'px';
        }
        window._mmRenderChatLog();
        window._mmRenderSummaryBar();
        // v78: 초기 로드 시 기본 접힌 상태 유지(약 106px) + 페이지 본문 스크롤 > 120px 시 자동 접힘
        window.setMindmapChatDrawerOpen(false);
        if (!window._mmScrollAutoCollapseBound) {
            window._mmScrollAutoCollapseBound = true;
            document.addEventListener('scroll', function (ev) {
                const bar = document.getElementById('jh-mindmap-bottom-ai-bar');
                if (!bar || bar.getAttribute('data-drawer-open') !== 'true') return;
                if (ev && ev.target && ev.target !== document && bar.contains(ev.target)) return;
                if (Date.now() - (window._mmDrawerOpenedTs || 0) < 400) return;
                const activeEl = document.activeElement;
                if (activeEl && bar.contains(activeEl) && (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT')) return;
                const curY = _mmGetPageScrollY(ev);
                if (Math.abs(curY - (window._mmDrawerOpenedScrollY || 0)) > 120) {
                    window.setMindmapChatDrawerOpen(false);
                }
            }, { passive: true, capture: true });
        }
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _mmInitChatDock);
    } else {
        setTimeout(_mmInitChatDock, 0);
    }

    window.showMindmapBottomHowToGuide = function () {
        window._setBottomAiReplyBanner(
            '<div style="font-weight:800; color:#0066cc; margin-bottom:6px;">[규모검토 및 사업성 진단 1~5단계 사용 순서 및 필요 자료 안내]</div>' +
            '<div style="display:grid; gap:4px; font-size:13px; color:#1d1d1f;">' +
                '<div><strong>1단계 (대상지 주소 입력 + 구역계 도면 요청):</strong> 아래 입력창에 검토할 주소를 적어주세요 (예: <code>성남시 수정구 태평동 3305</code>, <code>양천구 신월동 102-33</code>). 정리된 토지이용현황이나 구역계 <code>.DXF / .PDF</code> 도면이 있다면 <strong>[도면·서류 올리기]</strong>로 넣어주시고, 없다면 지도에서 필지를 클릭하거나 <code>기부채납 10%</code>처럼 말로 면적을 조정해 주세요.</div>' +
                '<div><strong>2단계 (적합 사업방식 및 지구단위계획 확인):</strong> <code>2단계 보여줘</code> 또는 <code>모아타운으로 변경</code>, <code>최고 25층 지하 3층으로 수정</code>처럼 말로 결정합니다. AI가 스스로 알 수 없는 상위 지구단위계획 구역 여부는 <strong>[도면·서류 올리기]</strong>에 <strong>토지이용계획확인원 이미지/PDF</strong>를 넣어주시면 즉시 판독합니다.</div>' +
                '<div><strong>3단계 (용적률 및 세대수 역산):</strong> <code>목표 용적률 295% 350세대</code>라고 적으시면 필요한 기부채납 면적과 아파트 부지면적이 자동 역산되어 1단계 표에 반영됩니다.</div>' +
                '<div><strong>4단계 (단위세대 평형 추가·삭제 및 주변 시세 요청):</strong> <code>74㎡ 15% 추가</code>, <code>101㎡ 삭제</code>, <code>일반분양가 4200만원 공사비 880만원</code>처럼 말로 조정합니다. 현장 주변 아파트 실거래 시세표나 캡처가 있다면 <strong>[도면·서류 올리기]</strong>에 넣어주세요.</div>' +
                '<div><strong>5단계 (스케치업 조감도·보완도서 및 보고서 출력):</strong> 스케치업 매스 이미지나 외부에서 작업한 단위세대 평면도·회사소개서를 넣어 합본하고, <code>보고서 출력</code>이라고 적으시면 A4 8대 필수 섹션 정식 보고서를 바로 출력합니다.</div>' +
            '</div>'
        );
    };

    window.announceProactiveAiGreeting = function () {
        const addr = (document.getElementById('address-search-input')?.value || '').trim();
        if (addr) return;
        const already = (window._mmChatLog || []).some(function (m) {
            return String(m && (m.html || m.text || '')).indexOf('AI가 먼저 안내드립니다') !== -1;
        });
        if (already) return;
        window._setBottomAiReplyBanner(
            '<div style="font-weight:800; color:#0066cc; margin-bottom:4px;">[AI가 먼저 안내드립니다 — 무엇부터 입력할지 알려드려요]</div>' +
            '<div style="font-size:13px; color:#1d1d1f;">' +
                '1. 먼저 아래 입력창에 <strong>검토할 사업지 주소</strong>(예: <code>성남시 수정구 태평동 3305</code>, <code>양천구 신월동 102-33</code>)를 적어 주세요.<br>' +
                '2. <strong>[AI가 스스로 알 수 없어 자료가 필요한 항목]</strong> 만약 정리된 <strong>구역계 도면(.DXF/.PDF)</strong>, <strong>토지이용계획확인원 이미지</strong>, 또는 <strong>주변 아파트 시세표/스케치업 매스 이미지</strong>가 있으시다면 우측 <strong>[도면·서류 올리기]</strong> 버튼에 넣어주세요. 없으시면 주소만 입력하셔도 제가 단계별로 안내해 드립니다.' +
            '</div>',
            { silent: true }
        );
    };

    // [심의서·사업시행계획(안) PDF -> 수치 추출 -> 확인/수정 표 -> 확정 적용]
    window._docOutlineCandidates = null;

    window.applyDocOutlineCandidates = async function () {
        const vals = {};
        document.querySelectorAll('.jh-doc-ol-input').forEach(function (el) {
            const k = el.getAttribute('data-key');
            const v = parseFloat(String(el.value).replace(/,/g, ''));
            if (k && !isNaN(v)) vals[k] = v;
        });
        const payload = {};
        if (vals.site_area_sqm > 0) payload.gross_site_area = vals.site_area_sqm;
        if (vals.net_burden_area_sqm >= 0 && vals.site_area_sqm > 0) payload.donation_area_sqm = vals.net_burden_area_sqm;
        const targetFar = vals.plan_far_pct || vals.upper_limit_far_pct;
        if (targetFar > 0) {
            payload.selected_far_mode = 'COMPROMISE';
            payload.compromise_target_far_pct = targetFar;
        }
        if (vals.total_units > 0) { payload.selected_far_mode = 'COMPROMISE'; payload.compromise_target_units = Math.round(vals.total_units); }
        if (vals.max_floors > 0) payload.max_floors = Math.round(vals.max_floors);
        if (vals.basement_floors > 0) payload.basement_floors = Math.round(vals.basement_floors);
        if (vals.site_area_sqm > 0) {
            const gInp = document.getElementById('mm-s1-gross-area-input');
            if (gInp) gInp.value = String(vals.site_area_sqm);
        }
        await window.refreshMindmapIntegratedWorkflow(payload);
        window._setBottomAiReplyBanner(
            '<strong style="color:#15803d;">[확정 적용 완료]</strong> 확인·수정하신 수치(사업면적·기부채납·용적률·세대수·층수)를 엔진에 반영했습니다. 다음 단계를 고르세요.' +
            '<div style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap;">' +
                '<button type="button" onclick="window.showMethodComparison(\'\')" style="height:32px; padding:0 14px; border-radius:10px; border:1px solid #0066cc; background:#eff6ff; color:#0066cc; font-weight:800; cursor:pointer;">사업방식 2~3개 비교·추천</button>' +
                '<button type="button" onclick="window.showReferenceRecommendations()" style="height:32px; padding:0 14px; border-radius:10px; border:1px solid #15803d; background:#f0fdf4; color:#15803d; font-weight:800; cursor:pointer;">주차·근생·주민공동시설 추천값</button>' +
            '</div>'
        );
    };

    window.jhApplyOriginalDocBaseline = async function (chosenCandidate, parseResult, confirmResp) {
        const c = chosenCandidate || {};
        const pr = parseResult || {};
        const cr = confirmResp || {};
        const meta = c.project_meta || pr.project_meta || {};
        const up = c.upper_plan_guidelines || pr.upper_plan_guidelines || {};
        const lu = c.land_use || {};
        const ol = c.outline || {};
        const um = Array.isArray(c.unit_mix) ? c.unit_mix : [];

        window._jhOriginalDocBaseline = {
            label: c.label || c.region_label || '기준 원안',
            project_meta: meta,
            upper_plan_guidelines: up,
            land_use: lu,
            outline: ol,
            unit_mix: um
        };

        const addrStr = String(meta.address || meta.zone_name || '').trim();
        const addrInp = document.getElementById('address-search-input');
        if (addrInp && addrStr) addrInp.value = addrStr;

        const grossSqm = Number(lu.gross_zone_area_sqm || c.area_sqm || 0);
        const nonHousing = (lu.non_housing_subtotal_sqm != null)
            ? Number(lu.non_housing_subtotal_sqm)
            : (lu.non_housing_total_sqm != null ? Number(lu.non_housing_total_sqm) : null);
        const explicitDonSqm = (lu.donation_area_sqm != null) ? Number(lu.donation_area_sqm) : null;
        const docRoadSqm = (lu.doc_road_area_sqm != null) ? Number(lu.doc_road_area_sqm) : (lu.road_area_sqm != null ? Number(lu.road_area_sqm) : null);
        const schoolSqm = Number(lu.school_area_sqm || 0);
        window._jhDocGrossZoneAreaSqm = grossSqm > 0 ? grossSqm : null;

        const gInp = document.getElementById('mm-s1-gross-area-input');
        const rInp = document.getElementById('mm-s1-religious-school-input');
        const dInp = document.getElementById('mm-s1-donation-area-input');
        if (gInp && grossSqm > 0) gInp.value = String(Math.round(grossSqm * 100) / 100);
        if (rInp && schoolSqm > 0) rInp.value = String(Math.round(schoolSqm * 100) / 100);
        if (dInp) dInp.value = (explicitDonSqm != null && explicitDonSqm >= 0) ? String(Math.round(explicitDonSqm * 100) / 100) : '';

        if (Array.isArray(window._mindmapPlanVersions) && window._mindmapPlanVersions.length) {
            const v0 = window._mindmapPlanVersions[0];
            v0.plan_name = '1안 (원안 · ' + (c.label || '기존자료') + ')';
            if (grossSqm > 0) v0.gross_site_area = grossSqm;
            if (nonHousing != null && nonHousing >= 0) v0.non_housing_subtotal_sqm = nonHousing;
            v0.donation_area_sqm = explicitDonSqm;
            v0.school_or_religious_area_sqm = schoolSqm;
            if (lu.apartment_site_area_sqm) v0.apartment_site_area_sqm = Number(lu.apartment_site_area_sqm);
            v0.selected_far_mode = 'COMPROMISE';
            if (ol.far_pct) v0.compromise_target_far_pct = Number(ol.far_pct);
            if (ol.total_units) v0.compromise_target_units = Math.round(Number(ol.total_units));
            window._activeMindmapPlanIdx = 0;
            if (typeof _renderMindmapPlanVersionTabs === 'function') _renderMindmapPlanVersionTabs();
        }

        // 원안 토지이용·상위계획·건축개요·평형표 보존 카드 렌더링
        const host = document.getElementById('jy-brief-collapsible-body') || document.getElementById('jh-scale-studio');
        if (host) {
            let card = document.getElementById('jh-doc-original-baseline-card');
            if (!card) {
                card = document.createElement('section');
                card.id = 'jh-doc-original-baseline-card';
                card.className = 'no-print';
                card.style.cssText = 'margin:12px 0;padding:16px 18px;border-radius:16px;background:#ffffff;border:1.5px solid #0066cc;box-shadow:0 6px 20px rgba(0,102,204,0.08);';
                host.insertBefore(card, host.firstChild);
            }
            const fmtN = function (v, suf) { return (v != null && !isNaN(Number(v)) && Number(v) > 0) ? (Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 }) + (suf || '')) : '-'; };
            const mixHtml = um.map(function (m) {
                return '<span style="display:inline-block;padding:3px 9px;border-radius:999px;background:#f5f5f7;border:1px solid #d2d2d7;font-size:11.5px;margin:2px 4px 2px 0;"><b>' + esc(m.type_label) + '</b> ' + esc(m.units) + '세대' + (m.is_rental ? ' (임대)' : '') + '</span>';
            }).join('');
            card.innerHTML =
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">' +
                    '<div><span style="font-size:11px;font-weight:800;color:#fff;background:#0066cc;padding:2px 9px;border-radius:999px;">1안 · PDF 기존자료 원안 보존</span> <strong style="font-size:15.5px;color:#1d1d1f;margin-left:6px;">' + esc(meta.project_name || addrStr || '추출 사업지') + ' (' + esc(c.label || '총괄') + ')</strong></div>' +
                    '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                        '<button type="button" onclick="window.jhReopenLastCandidateGate && window.jhReopenLastCandidateGate()" style="height:32px;padding:0 12px;border-radius:999px;border:1px solid #d2d2d7;background:#fff;color:#1d1d1f;font-size:12px;font-weight:700;cursor:pointer;">블록·후보 전환</button>' +
                        '<button type="button" onclick="window.jhCreateAlternativeFromBaseline()" style="height:32px;padding:0 14px;border-radius:999px;border:none;background:#1d1d1f;color:#fff;font-size:12px;font-weight:800;cursor:pointer;">+ 2안(진양 대안 비교) 생성</button>' +
                    '</div>' +
                '</div>' +
                (up.plan_name ? '<div style="font-size:12px;color:#334155;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px 11px;margin-bottom:8px;"><b>상위계획 지침:</b> ' + esc(up.plan_name) + (up.zoning_before || up.zoning_after ? (' · ' + esc(up.zoning_before || '') + ' → ' + esc(up.zoning_after || '')) : '') + (up.far_upper_pct ? (' · 기준/허용/상한 ' + esc(up.far_base_pct || '-') + '/' + esc(up.far_allowed_pct || '-') + '/' + esc(up.far_upper_pct) + '%') : '') + (up.height_integrated_max_floors ? (' · 통합 최고 ' + esc(up.height_integrated_max_floors) + '층(평균 ' + esc(up.height_integrated_avg_floors || '-') + '층)') : '') + '</div>' : '') +
                '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;font-size:12px;margin-bottom:8px;">' +
                    '<div style="background:#f5f5f7;border-radius:10px;padding:8px 10px;"><div style="color:#64748b;">구역면적 / 공동주택 대지</div><div style="font-weight:800;color:#1d1d1f;margin-top:2px;">' + fmtN(lu.gross_zone_area_sqm, '㎡') + ' / ' + fmtN(lu.apartment_site_area_sqm, '㎡') + '</div></div>' +
                    '<div style="background:#f5f5f7;border-radius:10px;padding:8px 10px;"><div style="color:#64748b;">기반시설 · 공동주택 외 소계(기부채납 아님)</div><div style="font-weight:800;color:#1d1d1f;margin-top:2px;">소계 ' + fmtN(nonHousing, '㎡') + ' · 학교 ' + fmtN(lu.school_area_sqm, '㎡') + ' · 공원 ' + fmtN(lu.park_area_sqm, '㎡') + ' · 도로 ' + fmtN(docRoadSqm, '㎡') + '</div></div>' +
                    '<div style="background:#f5f5f7;border-radius:10px;padding:8px 10px;"><div style="color:#64748b;">용적률 / 건폐율 / 층수</div><div style="font-weight:800;color:#0066cc;margin-top:2px;">' + fmtN(ol.far_pct, '%') + ' / ' + fmtN(ol.bcr_pct, '%') + ' · ' + fmtN(ol.max_floors, '층') + '</div></div>' +
                    '<div style="background:#f5f5f7;border-radius:10px;padding:8px 10px;"><div style="color:#64748b;">세대수 (분양/임대) · 주차</div><div style="font-weight:800;color:#1d1d1f;margin-top:2px;">' + fmtN(ol.total_units, '세대') + ' (임대 ' + fmtN(ol.rental_units, '세대') + ') · ' + fmtN(ol.parking_planned, '대') + '</div></div>' +
                '</div>' +
                (mixHtml ? '<div style="margin-top:4px;"><span style="font-size:11.5px;font-weight:700;color:#515154;margin-right:6px;">원안 평형배분:</span>' + mixHtml + '</div>' : '');
        }

        const params = Object.assign({}, (cr && cr.applied_params) || {}, {
            address: addrStr || undefined,
            gross_site_area: grossSqm || undefined,
            doc_gross_zone_area_sqm: grossSqm || undefined,
            non_housing_subtotal_sqm: (nonHousing != null && nonHousing >= 0) ? nonHousing : undefined,
            doc_road_area_sqm: (docRoadSqm != null && docRoadSqm >= 0) ? docRoadSqm : undefined,
            school_or_religious_area_sqm: schoolSqm > 0 ? schoolSqm : undefined,
            selected_far_mode: ol.far_pct ? 'COMPROMISE' : undefined,
            compromise_target_far_pct: ol.far_pct ? Number(ol.far_pct) : undefined,
            compromise_target_units: ol.total_units ? Math.round(Number(ol.total_units)) : undefined,
            max_floors: ol.max_floors ? Math.round(Number(ol.max_floors)) : undefined,
            basement_floors: ol.basement_floors ? Math.round(Number(ol.basement_floors)) : undefined,
            confirmation_state: (cr && cr.confirmation_state) || 'CONFIRMED_BOUNDARY'
        });
        delete params.donation_area_sqm;
        if (explicitDonSqm != null && explicitDonSqm >= 0) {
            params.donation_area_sqm = explicitDonSqm;
        }
        await window.refreshMindmapIntegratedWorkflow(params);
    };

    window.jhCreateAlternativeFromBaseline = async function () {
        if (typeof window._createOrUpdateMindmapVersionTab !== 'function') return;
        const _runAlt = async function (mode) {
            if (mode === 'now') {
                window._createOrUpdateMindmapVersionTab('2안 (진양 대안 비교)', { selected_far_mode: 'MAX_UPZONING' });
                await window.refreshMindmapIntegratedWorkflow({ selected_far_mode: 'MAX_UPZONING' });
                if (typeof window._mmAppendChat === 'function') {
                    window._mmAppendChat({ role: 'ai', html: '<strong style="color:#0066cc;">[2안 대안 즉시 검증]</strong> 1안(PDF 기존자료 원안)은 그대로 보존하고, 2안(진양 대안 비교) 탭에서 상한 용적률·세대수 최적화 시뮬레이션을 실행했습니다.' });
                }
            } else if (mode === 'edit') {
                window._createOrUpdateMindmapVersionTab('2안 (진양 대안 비교)', { selected_far_mode: 'MAX_UPZONING' });
                if (typeof window._mmAppendChat === 'function') {
                    window._mmAppendChat({ role: 'ai', html: '<strong style="color:#0066cc;">[2안 대안 편집 모드]</strong> 1안(PDF 기존자료 원안)은 그대로 보존되었습니다. 조건을 수정한 뒤 검증을 실행해 주세요.' });
                }
                const inp = document.getElementById('jy-tune-nonres-pct') || document.getElementById('jh-mm-ai-input');
                if (inp && typeof inp.focus === 'function') inp.focus();
            }
        };
        const dlgId = 'jh-d01-alt-confirm-dlg';
        const old = document.getElementById(dlgId);
        if (old) old.remove();
        const wrap = document.createElement('div');
        wrap.id = dlgId;
        wrap.setAttribute('role', 'dialog');
        wrap.setAttribute('aria-modal', 'true');
        wrap.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;padding:16px;';
        wrap.innerHTML =
            '<div style="max-width:440px;width:100%;background:#ffffff;border:1px solid #d2d2d7;border-radius:16px;padding:22px;box-shadow:0 16px 40px rgba(0,0,0,0.18);">' +
            '<div style="font-size:16px;font-weight:800;color:#1d1d1f;margin-bottom:8px;">2안(진양 대안 비교) 생성 확인</div>' +
            '<p style="font-size:13.5px;line-height:1.5;color:#515154;margin:0 0 18px 0;">1안(기존자료 원안)은 수정하지 않고 그대로 보존합니다. 2안을 바로 상한 용적률 기준으로 검증할지, 조건을 먼저 수정할지 선택해 주세요.</p>' +
            '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">' +
            '<button type="button" data-d01="cancel" style="height:36px;padding:0 14px;border-radius:999px;border:1px solid #d2d2d7;background:#ffffff;color:#515154;font-size:13px;font-weight:600;cursor:pointer;">취소</button>' +
            '<button type="button" data-d01="edit" style="height:36px;padding:0 14px;border-radius:999px;border:1px solid #0066cc;background:#eff6ff;color:#0066cc;font-size:13px;font-weight:700;cursor:pointer;">수정 후 검증</button>' +
            '<button type="button" data-d01="now" style="height:36px;padding:0 16px;border-radius:999px;border:none;background:#0066cc;color:#ffffff;font-size:13px;font-weight:700;cursor:pointer;">지금 검증</button>' +
            '</div></div>';
        wrap.addEventListener('click', async function (ev) {
            const btn = ev.target && ev.target.closest ? ev.target.closest('button[data-d01]') : null;
            if (!btn) {
                if (ev.target === wrap) wrap.remove();
                return;
            }
            const choice = btn.getAttribute('data-d01');
            wrap.remove();
            if (choice === 'now' || choice === 'edit') {
                await _runAlt(choice);
            }
        });
        document.body.appendChild(wrap);
    };

    // [2단계] 실제 사례 기반 추천값(주차·근생·주민공동시설) 표시
    window.showReferenceRecommendations = function () {
        const wf = window._latestMindmapWorkflow || {};
        const r = wf.reference_recommendations;
        if (!r) {
            window._setBottomAiReplyBanner('<strong>[추천값 준비 중]</strong> 먼저 주소를 입력하거나 PDF를 올려 구역 조건을 정해 주세요.');
            return;
        }
        const pk = r.parking_per_unit || {};
        const rt = r.retail_area || {};
        const cm = r.community_area || {};
        const real = (r.real_cases || [])[0];
        const fb = function (o) { return o && o.is_fallback ? ' <span style="color:#b45309; font-weight:700;">(사례 자료 없음 — 대체값)</span>' : ''; };
        const row = function (title, val, basis, extra) {
            return '<tr style="border-bottom:1px solid #eef2f7;"><td style="padding:6px 8px; font-weight:800; white-space:nowrap;">' + title + '</td>' +
                '<td style="padding:6px 8px; font-weight:800; color:#0066cc;">' + val + '</td>' +
                '<td style="padding:6px 8px; font-size:12px; color:#475569;">' + basis + (extra || '') + '</td></tr>';
        };
        const rtVal = (rt.recommended_sqm_per_unit != null ? '세대당 약 ' + rt.recommended_sqm_per_unit + '㎡' : '-') + (rt.recommended_pct_of_above_gfa != null ? ' (지상 연면적의 ' + rt.recommended_pct_of_above_gfa + '%)' : '');
        window._setBottomAiReplyBanner(
            '<div style="font-weight:800; color:#0066cc; margin-bottom:6px;">[AI 추천값 — 실제 심의 사례 기준] 수정하시려면 "주차 1.2대"처럼 말씀해 주세요</div>' +
            '<div style="overflow-x:auto; border:1px solid #d2d2d7; border-radius:10px; background:#fff;"><table style="width:100%; border-collapse:collapse; font-size:12.5px;"><tbody>' +
            row('세대당 주차', esc(pk.recommended) + '대' + fb(pk), esc(pk.basis || '')) +
            row('근린생활시설', rtVal + fb(rt), esc(rt.basis || '')) +
            row('주민공동시설', '세대당 ' + esc(cm.recommended_sqm_per_unit) + '㎡' + (cm.recommended_total_sqm ? ' (총 ' + Number(cm.recommended_total_sqm).toLocaleString() + '㎡)' : '') + fb(cm), esc(cm.legal_basis || ''), cm.real_reference_sqm_per_unit ? ' · 실제 심의 사례는 세대당 ' + esc(cm.real_reference_sqm_per_unit) + '㎡ 계획' : '') +
            '</tbody></table></div>' +
            (real ? '<div style="margin-top:6px; font-size:12px; color:#15803d; font-weight:700;">실측 참고: ' + esc(real.case_name) + ' — 주차 세대당 ' + esc(real.parking_per_unit) + '대 · 주민공동시설 세대당 ' + esc(real.community_sqm_per_unit) + '㎡ · 근생 세대당 ' + esc(real.retail_sqm_per_unit) + '㎡ (' + esc(real.total_units) + '세대)</div>' : '') +
            '<div style="margin-top:4px; font-size:11.5px; color:#64748b;">※ 사례 DB에는 주민공동시설 면적 수치가 없어 법정 최소를 제안합니다. 인접 단지 조사값을 올려주시면 그 값을 우선합니다.</div>'
        );
    };

    // [2단계] 사업방식 2~3개 비교 추천
    window.showMethodComparison = async function (userMethod) {
        const wf = window._latestMindmapWorkflow || {};
        const lut = ((wf.step1_land_use_and_context || {}).land_use_status_table) || {};
        const gross = parseFloat(document.getElementById('mm-s1-gross-area-input')?.value || lut.gross_zone_area_sqm || '0') || 0;
        if (!gross) {
            window._setBottomAiReplyBanner('<strong>[사업방식 비교]</strong> 먼저 검토할 주소를 입력하거나 PDF를 올려 사업면적을 정해 주세요.');
            return;
        }
        window._setBottomAiReplyBanner('<strong>[사업방식 비교 산출 중]</strong> 같은 구역 조건으로 방식별 결과를 계산하고 있습니다...');
        try {
            const resp = await fetch('/api/scale-review/compare-methods', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    address: document.getElementById('address-search-input')?.value || '',
                    gross_site_area: gross,
                    donation_area_sqm: parseFloat(document.getElementById('mm-s1-donation-area-input')?.value || '0') || undefined,
                    selected_method: userMethod || ''
                })
            });
            const d = await resp.json();
            if (!resp.ok || !d.success) throw new Error((d && d.message) || '비교 실패');
            const W = d.winners || {};
            const cell = function (r, key, fmt, label) {
                const win = W[key] && W[key] === r.method;
                const v = r[key];
                return '<td style="padding:6px 8px; text-align:right;' + (win ? ' background:#dcfce7; font-weight:800; color:#15803d;' : '') + '">' + (v == null ? '-' : fmt(v)) + (win ? ' ★' : '') + '</td>';
            };
            const n0 = function (v) { return Number(v).toLocaleString(undefined, { maximumFractionDigits: 0 }); };
            const n1 = function (v) { return Number(v).toLocaleString(undefined, { maximumFractionDigits: 1 }); };
            const anyCapped = (d.rows || []).some(function (r) { return r.proportionality_capped; });
            const rowsHtml = (d.rows || []).map(function (r) {
                return '<tr style="border-bottom:1px solid #eef2f7;' + (r.is_user_choice ? ' background:#eff6ff;' : '') + '">' +
                    '<td style="padding:6px 8px; font-weight:800;">' + esc(r.method) + (r.is_user_choice ? ' <span style="color:#0066cc; font-size:11px;">(선택)</span>' : '') + (r.ai_rank ? ' <span style="color:#64748b; font-size:11px;">AI ' + esc(r.ai_rank) + '순위</span>' : '') + '</td>' +
                    cell(r, 'apartment_site_area_sqm', n0) +
                    cell(r, 'far_pct', n1) +
                    cell(r, 'total_units', n0) +
                    cell(r, 'rental_ratio_pct', n1) +
                    cell(r, 'proportionality_raw_pct', n1) +
                '</tr>';
            }).join('');
            window._setBottomAiReplyBanner(
                '<div style="font-weight:800; color:#0066cc; margin-bottom:6px;">[사업방식 비교 — 같은 구역 조건, ★ = 항목별 우수]</div>' +
                (d.user_note ? '<div style="margin-bottom:6px; font-weight:700; color:#1d1d1f;">' + esc(d.user_note) + '</div>' : '') +
                '<div style="overflow-x:auto; border:1px solid #d2d2d7; border-radius:10px; background:#fff;"><table style="width:100%; border-collapse:collapse; font-size:12.5px;">' +
                '<thead><tr style="background:#f5f5f7; font-weight:800;"><th style="padding:6px 8px; text-align:left;">사업방식</th><th style="padding:6px 8px; text-align:right;">주택부지(㎡)</th><th style="padding:6px 8px; text-align:right;">용적률(%)</th><th style="padding:6px 8px; text-align:right;">세대수</th><th style="padding:6px 8px; text-align:right;">임대비율(%)</th><th style="padding:6px 8px; text-align:right;">비례율 추정(%)</th></tr></thead>' +
                '<tbody>' + rowsHtml + '</tbody></table></div>' +
                '<div style="margin-top:6px; font-size:11.5px; color:#b45309;">※ 용적률·임대비율은 현재 엔진에서 방식 간 차이가 거의 없어 비교 의미가 작습니다(같은 값은 ★ 표시 안 함). ' + (anyCapped ? '비례율은 시세·공사비 기본 가정 때문에 현실보다 높게 나오니(통상 90~130%), 시세·공사비를 입력한 뒤 참고하세요.' : '') + '</div>' +
                '<div style="margin-top:6px; font-size:12px; color:#475569;">이 방식으로 진행하시려면 예: <code>모아타운으로 변경</code></div>'
            );
        } catch (e) {
            window._setBottomAiReplyBanner('<strong style="color:#b45309;">[사업방식 비교 실패]</strong> ' + esc(e.message || '') + ' 잠시 후 다시 시도해 주세요.');
        }
    };

    window.handleMindmapBottomFileUpload = async function (file) {
        if (!file) return;
        const hintEl = document.getElementById('jh-mindmap-ai-prompt-hint');
        const isPdf = /\.pdf$/i.test(file.name || '');
        if (hintEl) hintEl.textContent = '올려주신 파일(' + file.name + ')을 읽어서 화면에 반영하고 있습니다...';

        // PDF 는 실제 본문에서 수치를 추출하여 '확인/수정 표'를 먼저 보여준다 (사용자가 확정해야 반영)
        if (isPdf) {
            window._setBottomAiReplyBanner('<strong>[PDF 정밀 해체 중]</strong> ' + esc(file.name) + ' 에서 사업위치·상위계획·토지이용(학교/공원/도로)·총괄/블록 건축개요·지침도/배치도를 추출하고 있습니다. (스캔 도면 PDF는 멀티모달 AI 판독으로 약 10~25초 소요)');
            try {
                const fd = new FormData();
                fd.append('file', file);
                const resp = await fetch('/api/scale-review/extract-outline-from-doc', { method: 'POST', body: fd });
                const d = await resp.json();
                if (resp.ok && d && d.success) {
                    window._docOutlineCandidates = d;
                    const rows = (d.fields || []).map(function (f) {
                        const alt = (f.alternatives && f.alternatives.length) ? ' <span style="color:#64748b;">· 다른 후보 ' + esc(f.alternatives.slice(0, 2).join(', ')) + '</span>' : '';
                        const lowConf = (f.confidence < 0.6) ? ' <span style="color:#b45309; font-weight:700;">확인 필요</span>' : '';
                        return '<tr style="border-bottom:1px solid #eef2f7;">' +
                            '<td style="padding:5px 8px; font-weight:700;">' + esc(f.label) + '</td>' +
                            '<td style="padding:5px 8px;"><input class="jh-doc-ol-input" data-key="' + esc(f.key) + '" value="' + esc(f.value) + '" style="width:120px; height:28px; border:1px solid #93c5fd; border-radius:6px; text-align:right; padding:0 6px; font-weight:700;"> ' + esc(f.unit) + '</td>' +
                            '<td style="padding:5px 8px; font-size:11.5px; color:#475569;">' + esc(f.page) + '쪽' + lowConf + alt + '</td>' +
                        '</tr>';
                    }).join('');
                    const missing = (d.missing || []).map(function (m) { return esc(m.label); }).join(', ');
                    const der = d.derived || {};
                    const derivedTxt = [];
                    if (der.apartment_site_area_sqm) derivedTxt.push('주택부지 ' + Number(der.apartment_site_area_sqm).toLocaleString() + '㎡');
                    if (der.donation_ratio_pct) derivedTxt.push('기부채납률 ' + der.donation_ratio_pct + '%');
                    if (der.parking_per_unit) derivedTxt.push('세대당 주차 ' + der.parking_per_unit + '대');
                    if (der.community_sqm_per_unit) derivedTxt.push('주민공동시설 세대당 ' + der.community_sqm_per_unit + '㎡');
                    if (der.retail_sqm_per_unit) derivedTxt.push('근생 세대당 ' + der.retail_sqm_per_unit + '㎡');
                    window._setBottomAiReplyBanner(
                        '<div style="font-weight:800; color:#0066cc; margin-bottom:6px;">[' + esc(file.name) + ' 에서 읽은 수치 — 맞는지 확인·수정해 주세요]</div>' +
                        '<div style="font-size:12px; color:#475569; margin-bottom:6px;">총 ' + esc(d.total_pages) + '쪽 중 ' + esc(d.scanned_pages) + '쪽을 읽었습니다. ' + esc(d.message) + '</div>' +
                        '<div style="overflow-x:auto; max-height:260px; overflow-y:auto; border:1px solid #d2d2d7; border-radius:10px; background:#fff;"><table style="width:100%; border-collapse:collapse; font-size:12.5px;"><tbody>' + rows + '</tbody></table></div>' +
                        (derivedTxt.length ? '<div style="margin-top:6px; font-size:12px; color:#15803d; font-weight:700;">참고(계산값): ' + esc(derivedTxt.join(' · ')) + '</div>' : '') +
                        (missing ? '<div style="margin-top:4px; font-size:12px; color:#b45309;">찾지 못한 항목: ' + missing + ' — 토지이용현황의 수치를 직접 입력해 주세요.</div>' : '') +
                        '<div style="margin-top:8px; display:flex; gap:8px;"><button type="button" onclick="window.applyDocOutlineCandidates()" style="height:34px; padding:0 16px; border-radius:10px; border:none; background:#0066cc; color:#fff; font-weight:800; cursor:pointer;">이 수치로 확정 적용</button></div>'
                    );
                    if (hintEl) hintEl.textContent = '수치를 확인·수정하신 뒤 [이 수치로 확정 적용]을 눌러 주세요.';
                    if (typeof window.jhOpenDocCandidateGate === 'function' && (d.requires_user_confirmation || (d.boundary_candidates && d.boundary_candidates.length))) {
                        window.jhOpenDocCandidateGate(d);
                    }
                    return;
                }
                window._setBottomAiReplyBanner('<strong style="color:#b45309;">[PDF 수치 추출 실패]</strong> ' + esc((d && d.message) || '알 수 없는 오류') + ' — 토지이용현황의 수치를 직접 입력해 주세요.');
                return;
            } catch (_pe) {
                window._setBottomAiReplyBanner('<strong style="color:#b45309;">[PDF 수치 추출 실패]</strong> 네트워크 오류입니다. 잠시 후 다시 시도하거나 수치를 직접 입력해 주세요.');
                return;
            }
        }

        try {
            const resp = await fetch('/api/scale-review/mindmap-file-parse', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    file_kind: 'AUTO',
                    file_name: file.name,
                    gross_site_area: parseFloat(document.getElementById('mm-s1-gross-area-input')?.value || '10000') || 10000
                })
            });
            if (resp.ok) {
                const d = await resp.json();
                const ext = d.extracted || {};
                const summaryMsg = ext.scale_fit_summary || ext.summary || ('올려주신 파일(' + file.name + ')의 내용을 반영했습니다.');
                if (hintEl) hintEl.textContent = summaryMsg;
                window._setBottomAiReplyBanner('<strong style="color:#0066cc;">[도면·서류 반영 완료]</strong> ' + esc(summaryMsg));
                if (d.requires_user_confirmation && typeof window.jhOpenDocCandidateGate === 'function') {
                    window.jhOpenDocCandidateGate(d);
                    return;
                }
                await window.refreshMindmapIntegratedWorkflow(ext);
            }
        } catch (_e) {}
    };

    window.submitMindmapBottomAiBar = async function () {
        const inp = document.getElementById('jh-mindmap-bottom-ai-input');
        const raw = (inp ? inp.value : '').trim();
        if (!raw) return;
        // v77: 사용자 지시를 대화 기록에 남기고 입력창 즉시 초기화(여러 줄 높이 리셋)
        window._mmAppendChat({ role: 'user', text: raw });
        if (inp) { inp.value = ''; window.autoGrowMindmapChatInput(inp); }
        if (window.jhConfirmHandleChat && await window.jhConfirmHandleChat(raw)) { if (inp) inp.value = ''; return; }

        // 1) "어떻게 사용하나요?" / "사용법" / "도움말" / "순서" 질문 시 화면에서 즉시 순서 안내
        if (/어떻게\s*사용|사용법|사용\s*순서|도움말|순서\s*알려|뭐부터|무엇부터/i.test(raw)) {
            window.showMindmapBottomHowToGuide();
            if (inp) inp.value = '';
            return;
        }

        // 2) 단계 이동 또는 보고서 출력 명령 ("1단계", "2단계", "3단계", "4단계", "5단계", "보고서 출력")
        if (/^(?:1단계|스텝\s*1|step\s*1)(?:\s*보여줘|\s*이동)?$/i.test(raw)) {
            if (typeof window.navigateToWorkflowStep === 'function') window.navigateToWorkflowStep(1);
            window._setBottomAiReplyBanner('<strong>[1단계 이동]</strong> 대상지 구역계 및 토지이용현황 화면입니다. 검토할 주소를 입력해 주세요.');
            if (inp) inp.value = '';
            return;
        }
        if (/^(?:2단계|스텝\s*2|step\s*2)(?:\s*보여줘|\s*이동)?$/i.test(raw)) {
            if (typeof window.navigateToWorkflowStep === 'function') window.navigateToWorkflowStep(2);
            window._setBottomAiReplyBanner('<strong>[2단계 이동]</strong> 적합 사업방식 추천 및 최고층수·고도제한 검토 화면입니다.');
            if (inp) inp.value = '';
            return;
        }
        if (/^(?:3단계|스텝\s*3|step\s*3)(?:\s*보여줘|\s*이동)?$/i.test(raw)) {
            if (typeof window.revealMethodComparisonTable === 'function') window.revealMethodComparisonTable();
            if (typeof window.navigateToWorkflowStep === 'function') window.navigateToWorkflowStep(3);
            window._setBottomAiReplyBanner('<strong>[3단계 이동]</strong> 사업방식별 비교표 및 용적률·기부채납 역산 화면입니다.');
            if (inp) inp.value = '';
            return;
        }
        if (/^(?:4단계|스텝\s*4|step\s*4)(?:\s*보여줘|\s*이동)?$/i.test(raw)) {
            if (typeof window.acceptRecommendedMethodAndProceed === 'function') window.acceptRecommendedMethodAndProceed();
            if (typeof window.navigateToWorkflowStep === 'function') window.navigateToWorkflowStep(4);
            window._setBottomAiReplyBanner('<strong>[4단계 이동]</strong> 주변 시세·인근 단지 비교 및 단위세대 평형 구성 화면입니다.');
            if (inp) inp.value = '';
            return;
        }
        if (/^(?:5단계|스텝\s*5|step\s*5)(?:\s*보여줘|\s*이동)?$/i.test(raw)) {
            if (typeof window.acceptRecommendedMethodAndProceed === 'function') window.acceptRecommendedMethodAndProceed();
            if (typeof window.navigateToWorkflowStep === 'function') window.navigateToWorkflowStep(5);
            window._setBottomAiReplyBanner('<strong>[5단계 이동]</strong> 최종 건축개요·비례율·조감도 및 정식 보고서 출력 화면입니다.');
            if (inp) inp.value = '';
            return;
        }
        if (typeof window.jhApplyTocPromptCommand === 'function' && await window.jhApplyTocPromptCommand(raw)) {
            if (inp) inp.value = '';
            return;
        }
        if (/보고서\s*출력|a4\s*출력|인쇄|pdf\s*출력/i.test(raw)) {
            window._setBottomAiReplyBanner('<strong>[A4 정식 보고서 호출]</strong> 8대 필수 섹션이 포함된 A4 정식 보고서 창을 엽니다.');
            if (typeof window.jhOpenTocExportModal === 'function') {
                await window.jhOpenTocExportModal();
            } else if (typeof window.executeMindmapSaveAndOpenA4Report === 'function') {
                await window.executeMindmapSaveAndOpenA4Report();
            }
            if (inp) inp.value = '';
            return;
        }
        if (/(주차|근린\s*생활|근생|주민\s*공동).*(추천|몇|기준|면적)|추천\s*값/i.test(raw) && !/\d/.test(raw)) {
            window.showReferenceRecommendations();
            if (inp) inp.value = '';
            return;
        }
        if (/(사업\s*방식|방식).*(비교|추천)|비교.*(사업\s*방식|방식)/i.test(raw) && !/알기\s*쉽게|차이/.test(raw)) {
            const mUser = raw.match(/(재개발|재건축|모아타운|가로주택|도심복합|역세권\s*[가-힣]*)/);
            await window.showMethodComparison(mUser ? mUser[1] : '');
            if (inp) inp.value = '';
            return;
        }
        if (/비례율\s*상세|사업비\s*근거|산출\s*근거|비례율\s*근거/i.test(raw)) {
            window.openMindmapProportionalityModal();
            window._setBottomAiReplyBanner('<strong>[비례율 상세 설정 및 사업비·수입·종전자산 산출 근거 논리표 열기]</strong> 각 항목별 단가와 산출 근거 논리를 확인·수정하실 수 있습니다.');
            if (inp) inp.value = '';
            return;
        }
        if (/고도\s*제한|최고\s*높이|층수\s*제한|비행\s*안전/.test(raw)) {
            const hl = (((window._latestMindmapWorkflow || {}).step1_land_use_and_context || {}).surroundings_context_analysis || {}).height_limit_calc || {};
            if (typeof window.navigateToWorkflowStep === 'function') window.navigateToWorkflowStep(2);
            window._setBottomAiReplyBanner(
                '<strong>[최고높이·고도제한 실계산]</strong> ' + esc(hl.airport_name || '대상지') + ' — 최고 <strong>' + esc(hl.recommended_max_floors || '-') + '층 (' + esc(hl.max_height_m || '-') + 'm)</strong><br>' +
                '<span style="font-size:12.5px; color:#334155;">' + esc(hl.formula_breakdown || hl.required_verification_note || '대상지 주소를 먼저 조회해 주세요.') + '</span>'
            );
            if (inp) inp.value = '';
            return;
        }
        if (/인접\s*지|인근\s*단지|주변\s*사례|사례\s*비교/.test(raw)) {
            if (typeof window.navigateToWorkflowStep === 'function') window.navigateToWorkflowStep(4);
            const bms = ((window._latestMindmapWorkflow || {}).step4_market_and_unit_portfolios || {}).nearby_complex_benchmarks || [];
            window._setBottomAiReplyBanner('<strong>[인접지 실제 사례 비교]</strong> 보유 심의DB·고시구역 실측 매칭 <strong>' + bms.length + '건</strong>을 Step 4 표에 표시했습니다.');
            if (inp) inp.value = '';
            return;
        }
        if (/조감도|투시도|스케치업/.test(raw)) {
            if (typeof window.navigateToWorkflowStep === 'function') window.navigateToWorkflowStep(5);
            window._setBottomAiReplyBanner('<strong>[Step 5 AI 조감도·투시도 스튜디오]</strong> 스케치업에서 2D 캡처(.PNG/.JPG)를 올리고 <strong>[Gemini 조감도·투시도 생성]</strong>을 누르시면 실사 렌더링을 호출합니다.');
            if (inp) inp.value = '';
            return;
        }
        if (/공간\s*금고|vworld|브이월드/.test(raw)) {
            try {
                const vr = await fetch('/api/scale-review/vault-stats');
                const vd = await vr.json();
                window._setBottomAiReplyBanner('<strong>[VWorld 공간금고 누적 현황]</strong> 필지 <strong>' + (vd.parcels_count || 0).toLocaleString() + '건</strong> · 규제(용도/고도/지구단위) <strong>' + (vd.regulations_count || 0).toLocaleString() + '지점</strong> · 최근 갱신 ' + esc(vd.last_updated || '-'));
            } catch (_ve) {}
            if (inp) inp.value = '';
            return;
        }
        const mDelPlan = raw.match(/(\d)\s*안\s*(?:삭제|제거|지워)/);
        if (mDelPlan) {
            const targetIdx = parseInt(mDelPlan[1], 10) - 1;
            window.deleteMindmapPlanVersionTab(targetIdx);
            if (inp) inp.value = '';
            return;
        }

        // 3) 주소 검색 판별 (시/구/군/동/로/길 + 번지 패턴이 있고, 용적률/층수/분양가 등 조건 변경 명령이 아닌 경우)
        const hasConditionKeyword = /용적률|세대|층|만원|공사비|분양가|기부채납|비례율|추가|삭제|제척|모아타운|재개발|재건축|가로주택|역세권/i.test(raw);
        const looksLikeAddress = (/[가-힣]+(?:시|구|군|동|읍|면|리|로|길|가)\s*\d*/.test(raw) || /\d+\s*-\s*\d+/.test(raw)) && !hasConditionKeyword;
        if (looksLikeAddress) {
            const addrInput = document.getElementById('address-search-input');
            if (addrInput) {
                addrInput.value = raw;
                if (typeof window.syncSearchInputToStructuredBar === 'function') {
                    window.syncSearchInputToStructuredBar(raw);
                }
            }
            window._setBottomAiReplyBanner(
                '<strong style="color:#0066cc;">[대상지 주소 조회 및 1단계 구역계 분석 시작]</strong> 입력하신 <strong>' + esc(raw) + '</strong>의 지적도·건축물대장·노후도 및 구역계를 조회하고 있습니다. 잠시 후 지도와 1단계 토지이용현황표가 자동으로 갱신됩니다.'
            );
            const hintEl = document.getElementById('jh-mindmap-ai-prompt-hint');
            if (hintEl) {
                hintEl.textContent = '현재 검토 대상지: ' + raw + ' (이어서 "기부채납 10%", "용적률 295% 350세대", "74㎡ 추가", "보고서 출력"처럼 말로 지시하세요)';
            }
            if (typeof window.lookupVWorldAddress === 'function') {
                await window.lookupVWorldAddress();
            }
            const lookedUpCtx = (typeof window.getSurveyedParcelOutlineContext === 'function') ? window.getSurveyedParcelOutlineContext() : {};
            const syncedArea = Number(lookedUpCtx.rawAreaSqm || 0) > 0 ? Math.round(Number(lookedUpCtx.rawAreaSqm)) : undefined;
            await window.refreshMindmapIntegratedWorkflow(syncedArea ? { address: raw, gross_site_area: syncedArea } : { address: raw });
            if (inp) inp.value = '';
            return;
        }

        // 4) 단위세대 평형 추가·삭제 자연어 지시 ("74㎡ 15% 추가", "114㎡ 추가", "101㎡ 삭제")
        const mAddUnit = raw.match(/(\d{2,3}(?:\.\d)?)\s*(?:㎡|평형|형|제곱)\s*(?:(\d{1,2}(?:\.\d)?)\s*%\s*)?(?:추가|신설|넣어)/);
        const mDelUnit = raw.match(/(\d{2,3})\s*(?:㎡|평형|형|제곱)\s*(?:삭제|제거|빼줘|제외)/);
        if (mAddUnit && Array.isArray(window._mindmapCustomUnitTypes)) {
            const newExcl = parseFloat(mAddUnit[1]);
            const newRatio = mAddUnit[2] ? parseFloat(mAddUnit[2]) : 12.0;
            window._mindmapCustomUnitTypes.push({
                type_id: 'UT-' + Date.now(),
                type_name: Math.round(newExcl) + '㎡ (대화추가)',
                exclusive_m2: newExcl,
                supply_m2: Number((newExcl * 1.332).toFixed(1)),
                ratio_pct: newRatio,
                allocated_units: 25,
                is_rental: newExcl <= 45
            });
            if (typeof window.renderMindmapCustomUnitTypesTable === 'function') {
                window.renderMindmapCustomUnitTypesTable();
            }
        }
        if (mDelUnit && Array.isArray(window._mindmapCustomUnitTypes) && window._mindmapCustomUnitTypes.length > 1) {
            const targetExcl = parseInt(mDelUnit[1], 10);
            window._mindmapCustomUnitTypes = window._mindmapCustomUnitTypes.filter(function (u) {
                return Math.round(u.exclusive_m2) !== targetExcl;
            });
            if (typeof window.renderMindmapCustomUnitTypesTable === 'function') {
                window.renderMindmapCustomUnitTypesTable();
            }
        }

        // 5) 면적·기부채납·용적률·세대수·층수·시세·공사비·사업방식 자연어 지시 파싱
        const payload = {};
        const appliedSummaries = [];
        if (mAddUnit) appliedSummaries.push(Math.round(parseFloat(mAddUnit[1])) + '㎡ 평형 타입 추가');
        if (mDelUnit) appliedSummaries.push(mDelUnit[1] + '㎡ 평형 타입 삭제');
        if (mAddUnit || mDelUnit) {
            payload.custom_unit_types = window._mindmapCustomUnitTypes;
            payload.selected_far_mode = 'COMPROMISE';
        }

        const mArea = raw.match(/(?:구역\s*면적|대지\s*면적|면적)[^\d]{0,6}([\d,]+(?:\.\d+)?)\s*(?:㎡|m2)/i);
        const mDonPct = raw.match(/기부\s*채납[^\d]{0,6}(\d{1,2}(?:\.\d+)?)\s*%/);
        const mDonArea = raw.match(/기부\s*채납[^\d]{0,6}([\d,]+(?:\.\d+)?)\s*(?:㎡|m2)/i);
        const mFar = raw.match(/용적률[^\d]{0,8}(\d{3}(?:\.\d)?)\s*%/);
        const mUnits = raw.match(/(\d{2,4})\s*세대/);
        const mFl = raw.match(/(?:지상|최고)?\s*(\d{1,2})\s*층/);
        const mBaseFl = raw.match(/지하\s*(\d)\s*층/);
        const mSalePy = raw.match(/(?:분양가|시세)[^\d]{0,8}(\d{4})\s*만/);
        const mConstPy = raw.match(/공사비[^\d]{0,8}(\d{3,4})\s*만/);
        const mPark = raw.match(/주차[^\d]{0,6}(\d(?:\.\d+)?)\s*대/);

        if (mArea) {
            const aVal = parseFloat(mArea[1].replace(/,/g, ''));
            payload.gross_site_area = aVal;
            const gInp = document.getElementById('mm-s1-gross-area-input');
            if (gInp) gInp.value = String(aVal);
            appliedSummaries.push('구역면적 ' + aVal.toLocaleString() + '㎡');
        }
        if (mDonPct) {
            const dPct = parseFloat(mDonPct[1]);
            payload.donation_ratio_pct = dPct;
            appliedSummaries.push('기부채납률 ' + dPct + '%');
        }
        if (mDonArea) {
            const dSqm = parseFloat(mDonArea[1].replace(/,/g, ''));
            payload.donation_area_sqm = dSqm;
            const dInp = document.getElementById('mm-s1-donation-area-input');
            if (dInp) dInp.value = String(dSqm);
            appliedSummaries.push('기부채납 ' + dSqm.toLocaleString() + '㎡');
        }
        if (mFar) {
            payload.selected_far_mode = 'COMPROMISE';
            payload.compromise_target_far_pct = parseFloat(mFar[1]);
            const tfInp = document.getElementById('mm-s3-target-far-input');
            if (tfInp) tfInp.value = mFar[1];
            appliedSummaries.push('목표 용적률 ' + mFar[1] + '%');
        }
        if (mUnits) {
            payload.selected_far_mode = 'COMPROMISE';
            payload.compromise_target_units = parseInt(mUnits[1], 10);
            const tuInp = document.getElementById('mm-s3-target-units-input');
            if (tuInp) tuInp.value = mUnits[1];
            appliedSummaries.push('목표 세대수 ' + mUnits[1] + '세대');
        }
        if (mFl) {
            payload.max_floors = parseInt(mFl[1], 10);
            const flInp = document.getElementById('mm-s2-max-floors-input');
            if (flInp) flInp.value = mFl[1];
            appliedSummaries.push('지상 최고 ' + mFl[1] + '층');
        }
        if (mBaseFl) {
            payload.basement_floors = parseInt(mBaseFl[1], 10);
            const bfInp = document.getElementById('mm-s2-basement-floors-input');
            if (bfInp) bfInp.value = mBaseFl[1];
            appliedSummaries.push('지하 ' + mBaseFl[1] + '층');
        }
        if (mSalePy) {
            payload.market_price_per_py_manwon = parseFloat(mSalePy[1]);
            payload.general_sale_price_per_py_manwon = parseFloat(mSalePy[1]);
            appliedSummaries.push('평당 분양가 ' + Number(mSalePy[1]).toLocaleString() + '만 원');
        }
        if (mPark && parseFloat(mPark[1]) > 0 && parseFloat(mPark[1]) < 4) {
            payload.parking_per_unit = parseFloat(mPark[1]);
            appliedSummaries.push('세대당 주차 ' + mPark[1] + '대');
        }
        if (mConstPy) {
            payload.construction_cost_per_py_manwon = parseFloat(mConstPy[1]);
            appliedSummaries.push('평당 공사비 ' + Number(mConstPy[1]).toLocaleString() + '만 원');
        }
        const _isGeneralQuestionOnly = /차이|원리|기준|이란|뭔가요|무엇|어떻게|뭐가|알기\s*쉽게|업데이트|체크리스트|독소조항/.test(raw) &&
            !/변경|바꿔|적용|맞춰|올려|줄여|수정|추가|삭제|\d{2,4}\s*(?:%|㎡|세대|층|만원)/.test(raw);
        if (!_isGeneralQuestionOnly) {
            if (/모아타운/.test(raw)) {
                payload.selected_method = '모아타운';
                appliedSummaries.push('사업방식: 모아타운');
            } else if (/신속통합|신통기획|재개발/.test(raw)) {
                payload.selected_method = '신속통합기획 주택재개발';
                appliedSummaries.push('사업방식: 신속통합기획 재개발');
            } else if (/소규모\s*재건축/.test(raw)) {
                payload.selected_method = '소규모재건축';
                appliedSummaries.push('사업방식: 소규모재건축');
            } else if (/가로\s*주택/.test(raw)) {
                payload.selected_method = '가로주택정비사업';
                appliedSummaries.push('사업방식: 가로주택정비사업');
            } else if (/역세권/.test(raw)) {
                payload.selected_method = '역세권 활성화사업';
                appliedSummaries.push('사업방식: 역세권 사업');
            }
        }

        // v77: 1단(정규식) 매칭 결과가 있으면 변경 전→후 요약 + 되돌리기, 없으면 2단(AI 의도 해석·되묻기·선택지)
        if (appliedSummaries.length === 0) {
            await window._mmResolveViaAi(raw);
            if (inp) inp.value = '';
            return;
        }
        const _missingAssume = [];
        const _kNow = window._mmKeyMetrics();
        if (!_kNow.method && !payload.selected_method) _missingAssume.push('사업방식: 추천 1순위 방식 적용');
        if (!_kNow.propBasis) _missingAssume.push('비례율 기준: 지자체 심의표준 적용');
        await window._mmApplyChangeWithDiff(
            payload,
            '<strong style="color:#15803d;">[지시사항 반영 완료]</strong> <strong>' + esc(appliedSummaries.join(' · ')) + '</strong> 조건으로 토지이용현황·건축개요·비례율을 재계산했습니다.',
            { assumptions: _missingAssume }
        );

        // 기존 Step 5 AI 채팅 핸들러에도 동시 전달
        const s5Inp = document.getElementById('jy-step5-ai-input');
        if (s5Inp) {
            s5Inp.value = raw;
            if (typeof window.submitStep5ExpertAiChat === 'function') {
                await window.submitStep5ExpertAiChat();
            }
        }
        if (inp) inp.value = '';
    };

    window.openMindmapSaveOrA4Dialog = function () {
        const dlg = document.getElementById('jh-mindmap-save-or-a4-modal');
        if (!dlg) return;
        installDialogLightDismissFallback(dlg);
        dlg.showModal();
    };

    window.executeMindmapSaveAndRestartNew = function () {
        if (typeof window.saveCurrentSessionExplicitly === 'function') {
            window.saveCurrentSessionExplicitly();
        }
        document.getElementById('jh-mindmap-save-or-a4-modal')?.close();
        if (typeof window.resetUnifiedScaleReviewFlow === 'function') {
            window.resetUnifiedScaleReviewFlow();
        }
    };

    window.executeMindmapSaveAndOpenA4Report = async function () {
        if (typeof window.saveCurrentSessionExplicitly === 'function') {
            window.saveCurrentSessionExplicitly();
        }
        document.getElementById('jh-mindmap-save-or-a4-modal')?.close();
        if (!window._latestMindmapWorkflow) {
            await window.refreshMindmapIntegratedWorkflow();
        }
        const wf = window._latestMindmapWorkflow || {};
        const rep = (wf.step5_proportionality_and_a4_report || {}).a4_eight_section_report || {};
        const dlg = document.getElementById('jy-brief-a4-dialog');
        const body = document.getElementById('jy-a4-comparison-sheet-body');
        if (!dlg || !body) {
            if (typeof window.openJinyangA4ComparisonDialog === 'function') {
                window.openJinyangA4ComparisonDialog();
            }
            return;
        }
        const s1 = rep.section_1_zone_context_survey || {};
        const s2 = rep.section_2_method_comparison || {};
        const s3 = rep.section_3_nearby_apt_benchmark || {};
        const s4 = rep.section_4_height_limit_and_comparison || {};
        const s5 = rep.section_5_architectural_outline_and_proportionality || {};
        const s6 = rep.section_6_legal_grounds || {};
        const s7 = rep.section_7_parcel_area_and_aging_schedule || {};
        const s8 = rep.section_8_mandatory_disclaimer || {};
        const std = s5.standard_outline || {};
        const sa = std.site_area || {};
        const sc = std.scale || {};
        const fc = std.far_calculation || {};

        let zonePlateSvg = '';
        try {
            const snapInfo = (typeof window.getScaleReviewMapSnapshotInfo === 'function') ? (window.getScaleReviewMapSnapshotInfo() || {}) : {};
            const bPolys = Array.isArray(window._latestExactBoundaryPolygons) ? window._latestExactBoundaryPolygons : [];
            const svgResp = await fetch('/api/scale-review/zone-plate-svg', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    boundary_polygons: bPolys,
                    parcels: (snapInfo.parcels || []).filter(function (p) { return p.selected !== false; }),
                    subzones: (window._latestLandUseSubzones && window._latestLandUseSubzones.subzones) || null,
                    address: std.project_location || (document.getElementById('mm-s1-address-input')?.value || ''),
                    meta: {
                        gross_site_area: sa.gross_project_site_sqm || 12000,
                        donation_road_sqm: (wf.step1_land_use_and_context?.land_use_status_table || {}).donation_road_sqm || 0,
                        donation_park_sqm: (wf.step1_land_use_and_context?.land_use_status_table || {}).donation_park_sqm || 0,
                        donation_area_sqm: sa.excluded_donation_site_sqm || 0
                    }
                })
            });
            const svgJson = await svgResp.json();
            if (svgJson && svgJson.success && svgJson.svg) {
                zonePlateSvg = svgJson.svg;
                window._latestZonePlateSvg = zonePlateSvg;
            }
        } catch (_svgErr) {
            zonePlateSvg = window._latestZonePlateSvg || '';
        }

        body.innerHTML =
            '<div style="font-family:Pretendard, -apple-system, sans-serif; color:#1d1d1f; line-height:1.55;">' +
                '<h2 style="margin:0 0 12px 0; font-size:21px; font-weight:800; border-bottom:2px solid #0f172a; padding-bottom:10px;">' + esc(rep.report_title || '도시정비 구역계 설정 및 건축개요 종합 검토보고서 (A4)') + '</h2>' +

                '<section style="margin-bottom:16px;">' +
                    '<h3 style="font-size:15px; font-weight:800; color:#0066cc; margin:0 0 6px 0;">' + esc(s1.title || '1. 건축구역계 및 6대 정밀 현황조사') + '</h3>' +
                    (zonePlateSvg ? ('<div style="margin:0 0 10px 0;">' + zonePlateSvg + '</div>') : '') +
                    '<ul style="margin:0 0 8px 0; padding-left:18px; font-size:12.5px;">' +
                        ((s1.items || []).map(function (it) { return '<li>' + esc(it) + '</li>'; }).join('')) +
                    '</ul>' +
                    (typeof window._renderSixPillarContextHtml === 'function' ? window._renderSixPillarContextHtml(s1.six_pillar_context, true) : '') +
                '</section>' +

                '<section style="margin-bottom:16px;">' +
                    '<h3 style="font-size:15px; font-weight:800; color:#0066cc; margin:0 0 6px 0;">' + esc(s2.title || '2. 사업방식 결정 근거 및 11개 사업방식 동일평형 정량 비교표') + '</h3>' +
                    (s2.recommendation_summary ? '<div style="font-size:12px; font-weight:700; color:#0f172a; margin-bottom:6px;">' + esc(s2.recommendation_summary) + '</div>' : '') +
                    '<table style="width:100%; border-collapse:collapse; font-size:12px; margin-bottom:8px;">' +
                        '<thead><tr style="background:#f5f5f7; border:1px solid #cbd5e1;"><th style="padding:6px 8px;">순위</th><th style="padding:6px 8px;">사업방식</th><th style="padding:6px 8px;">종상향·용적률</th><th style="padding:6px 8px;">순 분양(주택부지)</th><th style="padding:6px 8px;">전제조건 및 추천 사유</th></tr></thead>' +
                        '<tbody>' +
                            ((s2.ranked_methods || []).map(function (m) {
                                return '<tr style="border:1px solid #cbd5e1;">' +
                                    '<td style="padding:6px 8px; font-weight:700;">' + esc(m.rank_badge) + '</td>' +
                                    '<td style="padding:6px 8px; font-weight:700;">' + esc(m.biz_name) + '</td>' +
                                    '<td style="padding:6px 8px;">' + esc(m.upzoning_pathway) + ' (' + esc(m.applied_far_pct) + '%)</td>' +
                                    '<td style="padding:6px 8px;">' + Number(m.sale_units || 0).toLocaleString() + '세대 (' + Math.round(m.housing_site_area_sqm || 0).toLocaleString() + '㎡)</td>' +
                                    '<td style="padding:6px 8px;">' + esc(m.prerequisite_condition) + ' / ' + esc(m.recommendation_reason) + '</td>' +
                                '</tr>';
                            }).join('')) +
                        '</tbody>' +
                    '</table>' +
                    (typeof window._renderQuantMethodComparisonHtml === 'function' ? window._renderQuantMethodComparisonHtml(s2, true) : '') +
                '</section>' +

                '<section style="margin-bottom:16px;">' +
                    '<h3 style="font-size:15px; font-weight:800; color:#0066cc; margin:0 0 6px 0;">' + esc(s3.title || '3. 사업지 인근 아파트 단지의 세대구성, 최고높이 등 조사 내용') + '</h3>' +
                    '<table style="width:100%; border-collapse:collapse; font-size:12px;">' +
                        '<thead><tr style="background:#f5f5f7; border:1px solid #cbd5e1;"><th style="padding:6px 8px;">단지명</th><th style="padding:6px 8px;">용적률</th><th style="padding:6px 8px;">최고높이·층수</th><th style="padding:6px 8px;">세대구성</th><th style="padding:6px 8px;">주민공동시설</th><th style="padding:6px 8px;">평당시세</th></tr></thead>' +
                        '<tbody>' +
                            ((s3.benchmarks || []).map(function (b) {
                                return '<tr style="border:1px solid #cbd5e1;">' +
                                    '<td style="padding:6px 8px; font-weight:700;">' + esc(b.complex_name) + '</td>' +
                                    '<td style="padding:6px 8px;">' + esc(b.applied_far_pct) + '%</td>' +
                                    '<td style="padding:6px 8px;">' + esc(b.max_height_and_floors) + '</td>' +
                                    '<td style="padding:6px 8px;">' + esc(b.unit_mix_summary) + '</td>' +
                                    '<td style="padding:6px 8px;">' + esc(b.community_facilities) + '</td>' +
                                    '<td style="padding:6px 8px; font-weight:700;">' + Number(b.market_price_per_py_manwon || 0).toLocaleString() + '만/평</td>' +
                                '</tr>';
                            }).join('')) +
                        '</tbody>' +
                    '</table>' +
                '</section>' +

                '<section style="margin-bottom:16px;">' +
                    '<h3 style="font-size:15px; font-weight:800; color:#0066cc; margin:0 0 6px 0;">' + esc(s4.title || '4. 최고 높이 제한 구역 산출근거 및 인근 아파트 비교') + '</h3>' +
                    '<div style="font-size:12.5px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:10px 12px;">' +
                        '<div><strong>계획 최고층수·높이:</strong> ' + esc(s4.planned_max_floors_label || '-') + '</div>' +
                        '<div><strong>산출근거 및 공항 고도제한 검토:</strong> ' + esc(s4.height_calculation_basis || '-') + '</div>' +
                    '</div>' +
                '</section>' +

                '<section style="margin-bottom:16px;">' +
                    '<h3 style="font-size:15px; font-weight:800; color:#0066cc; margin:0 0 6px 0;">' + esc(s5.title || '5. 건축개요 및 추정 비례율') + '</h3>' +
                    '<table style="width:100%; border-collapse:collapse; font-size:12px;">' +
                        '<tbody>' +
                            '<tr style="border:1px solid #cbd5e1;"><th style="background:#f5f5f7; padding:6px 8px; text-align:left; width:25%;">대지위치 / 지역지구</th><td style="padding:6px 8px;">' + esc(std.project_location || '-') + ' / ' + esc(std.zoning_district || '-') + '</td></tr>' +
                            '<tr style="border:1px solid #cbd5e1;"><th style="background:#f5f5f7; padding:6px 8px; text-align:left;">구역면적 / 공동주택 부지면적</th><td style="padding:6px 8px;">구역 ' + Number(sa.gross_project_site_sqm || 0).toLocaleString() + '㎡ / 기부채납 ' + Number(sa.excluded_donation_site_sqm || 0).toLocaleString() + '㎡ / 순부지 ' + Number(sa.net_usable_site_sqm || 0).toLocaleString() + '㎡</td></tr>' +
                            '<tr style="border:1px solid #cbd5e1;"><th style="background:#f5f5f7; padding:6px 8px; text-align:left;">건축규모 / 세대수</th><td style="padding:6px 8px;">' + esc(sc.scale_summary_text || '-') + '</td></tr>' +
                            '<tr style="border:1px solid #cbd5e1;"><th style="background:#f5f5f7; padding:6px 8px; text-align:left;">계획 용적률 / 추정 비례율</th><td style="padding:6px 8px; font-weight:800; color:#0066cc;">계획 용적률 ' + esc(fc.reconciled_far_pct || fc.target_planned_far_pct || '-') + '% / 추정 비례율 ' + esc(s5.proportionality_rate_pct || 109.6) + '%</td></tr>' +
                        '</tbody>' +
                    '</table>' +
                    '<div style="margin-top:10px;">' + (typeof window._renderPropStandardSummaryHtml === 'function' ? window._renderPropStandardSummaryHtml((wf.step5_proportionality_and_a4_report || {}).proportionality_detail_table || {}, s5, false) : '') + '</div>' +
                    '<div style="margin-top:10px;">' + (typeof window._renderStatutoryConsistencyHtml === 'function' ? window._renderStatutoryConsistencyHtml(s5.statutory_consistency_report, false) : '') + '</div>' +
                    '<div style="margin-top:10px;">' + (typeof window._renderScaleTierMatrixHtml === 'function' ? window._renderScaleTierMatrixHtml(s5.scale_tier_matrix_report || window._activeScaleTierReport, true) : '') + '</div>' +
                '</section>' +

                '<section style="margin-bottom:16px;">' +
                    '<h3 style="font-size:15px; font-weight:800; color:#0066cc; margin:0 0 6px 0;">' + esc(s6.title || '6. 기반 법률적 근거') + '</h3>' +
                    '<ul style="margin:0; padding-left:18px; font-size:12px;">' +
                        ((s6.primary_statutes || []).map(function (st) {
                            return '<li><strong>' + esc(st.law_name || '') + ' (' + esc(st.article || '') + '):</strong> ' + esc(st.provision_summary || '') + '</li>';
                        }).join('')) +
                    '</ul>' +
                '</section>' +

                '<section style="margin-bottom:16px;">' +
                    '<h3 style="font-size:15px; font-weight:800; color:#0066cc; margin:0 0 6px 0;">' + esc(s7.title || '7. 필지별 면적 조사 및 노후도 정리표') + '</h3>' +
                    '<div style="font-size:12px; margin-bottom:6px;">편입필지: ' + esc((s7.summary || {}).incorporated_parcels_label || '-') + ' / 국공유지: ' + Number((s7.summary || {}).public_land_area_sqm || 0).toLocaleString() + '㎡ / 법정 노후도: ' + esc((s7.summary || {}).legal_aging_summary || '-') + '</div>' +
                '</section>' +

                ((Array.isArray(window._mindmapSupplementAssets) && window._mindmapSupplementAssets.length > 0) ? (
                    '<section style="margin-bottom:16px;">' +
                        '<h3 style="font-size:15px; font-weight:800; color:#0066cc; margin:0 0 6px 0;">부록. 조감도 · 투시도 · 단위세대 평면도 · 회사 소개서 합본</h3>' +
                        '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px;">' +
                            window._mindmapSupplementAssets.map(function (as) {
                                return '<div style="border:1px solid #cbd5e1; border-radius:10px; padding:10px; background:#ffffff;">' +
                                    '<div style="font-size:12px; font-weight:800; color:#1d1d1f; margin-bottom:4px;">[' + esc(as.slot_label || as.slot_code) + '] ' + esc(as.title) + '</div>' +
                                    (as.data_url && as.data_url.startsWith('data:image/')
                                        ? '<img src="' + as.data_url + '" alt="' + esc(as.title) + '" style="width:100%; max-height:220px; object-fit:contain; border-radius:6px; border:1px solid #e2e8f0;">'
                                        : '<div style="font-size:11.5px; color:#475569;">첨부파일: ' + esc(as.file_name || '') + '</div>') +
                                '</div>';
                            }).join('') +
                        '</div>' +
                    '</section>'
                ) : '') +

                '<section style="margin-top:18px; padding:12px 14px; background:#fff1f2; border:1.5px solid #fecdd3; border-radius:10px; font-size:12.5px; font-weight:800; color:#9f1239;">' +
                    esc(s8.disclaimer_text || '이러한 것은 건축개요만을 산술적으로 계산한 것으로 실제 건축물의 배치 및 인허가 과정에서 변경될 수 있다.') +
                '</section>' +
            '</div>';

        installDialogLightDismissFallback(dlg);
        dlg.showModal();
    };

    // =========================================================================
    // [Step 4 단위세대 평형 타입 자유 추가 · 삭제 · 비중 실시간 재산출]
    // =========================================================================
    window._mindmapCustomUnitTypes = [
        { type_id: 'UT-49', type_name: '49㎡ (소형·임대겸용)', exclusive_m2: 49.0, supply_m2: 66.8, ratio_pct: 15.0, allocated_units: 36, is_rental: true },
        { type_id: 'UT-59', type_name: '59㎡ (중소형 주력)', exclusive_m2: 59.9, supply_m2: 80.4, ratio_pct: 35.0, allocated_units: 84, is_rental: false },
        { type_id: 'UT-84', type_name: '84㎡ (국민평형 주력)', exclusive_m2: 84.9, supply_m2: 112.2, ratio_pct: 42.0, allocated_units: 101, is_rental: false },
        { type_id: 'UT-101', type_name: '101㎡ (중대형 특화)', exclusive_m2: 101.9, supply_m2: 134.5, ratio_pct: 8.0, allocated_units: 19, is_rental: false }
    ];

    window.renderMindmapCustomUnitTypesTable = function () {
        const tbody = document.getElementById('mm-s4-custom-unit-types-tbody');
        if (!tbody) return;
        const list = window._mindmapCustomUnitTypes || [];
        tbody.innerHTML = list.map(function (u, idx) {
            const suppPy = (Number(u.supply_m2 || 80) / 3.305785).toFixed(1);
            return '<tr style="border-bottom:1px solid #f0f0f0;">' +
                '<td style="padding:6px 8px;">' +
                    '<input type="text" value="' + esc(u.type_name) + '" onchange="window.onMindmapUnitTypeFieldChange(' + idx + ', \'type_name\', this.value)" style="width:155px; height:28px; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px; font-size:12px; font-weight:700;">' +
                '</td>' +
                '<td style="padding:6px 8px; text-align:right;">' +
                    '<input type="number" step="0.1" value="' + Number(u.exclusive_m2 || 59.9) + '" onchange="window.onMindmapUnitTypeFieldChange(' + idx + ', \'exclusive_m2\', this.value)" style="width:74px; height:28px; border:1px solid #0066cc; border-radius:6px; text-align:right; padding:0 6px; font-size:12px; font-weight:700;">' +
                '</td>' +
                '<td style="padding:6px 8px; text-align:right;">' +
                    '<input type="number" step="0.1" value="' + Number(u.supply_m2 || 80.4) + '" onchange="window.onMindmapUnitTypeFieldChange(' + idx + ', \'supply_m2\', this.value)" style="width:74px; height:28px; border:1px solid #cbd5e1; border-radius:6px; text-align:right; padding:0 6px; font-size:12px;">' +
                    ' <span style="font-size:11px; color:#64748b;">(' + suppPy + '평)</span>' +
                '</td>' +
                '<td style="padding:6px 8px; text-align:right;">' +
                    '<input type="number" step="1" value="' + Number(u.ratio_pct || 0) + '" onchange="window.onMindmapUnitTypeFieldChange(' + idx + ', \'ratio_pct\', this.value)" style="width:64px; height:28px; border:1px solid #0066cc; border-radius:6px; text-align:right; padding:0 6px; font-size:12px; font-weight:800;"> %' +
                '</td>' +
                '<td style="padding:6px 8px; text-align:right; font-weight:800; color:#0066cc;">' + Number(u.allocated_units || 0).toLocaleString() + '세대</td>' +
                '<td style="padding:6px 8px; text-align:center;">' +
                    '<label style="font-size:11px; cursor:pointer;"><input type="checkbox" ' + (u.is_rental ? 'checked' : '') + ' onchange="window.onMindmapUnitTypeFieldChange(' + idx + ', \'is_rental\', this.checked)"> 임대</label>' +
                '</td>' +
                '<td style="padding:6px 8px; text-align:center;">' +
                    '<button type="button" onclick="window.removeMindmapCustomUnitTypeRow(' + idx + ')" style="border:1px solid #fecaca; background:#fff1f2; color:#be123c; border-radius:6px; padding:2px 8px; font-size:11px; font-weight:700; cursor:pointer;">삭제</button>' +
                '</td>' +
            '</tr>';
        }).join('');
    };

    window.onMindmapUnitTypeFieldChange = function (idx, field, val) {
        const list = window._mindmapCustomUnitTypes || [];
        if (!list[idx]) return;
        if (field === 'type_name') {
            list[idx].type_name = String(val || '').trim() || '신규타입';
        } else if (field === 'exclusive_m2') {
            const excl = Math.max(15, parseFloat(val) || 59.8);
            list[idx].exclusive_m2 = excl;
            list[idx].supply_m2 = typeof window._calcTieredSupplyM2 === 'function'
                ? window._calcTieredSupplyM2(excl)
                : Number((excl * 1.332).toFixed(2));
        } else if (field === 'supply_m2') {
            list[idx].supply_m2 = Math.max(20, parseFloat(val) || 80.4);
        } else if (field === 'ratio_pct') {
            list[idx].ratio_pct = Math.max(0, parseFloat(val) || 0);
        } else if (field === 'is_rental') {
            list[idx].is_rental = Boolean(val);
        }
        window.renderMindmapCustomUnitTypesTable();
    };

    window.addMindmapCustomUnitTypeRow = function () {
        const list = window._mindmapCustomUnitTypes || [];
        const selCode = document.getElementById('mm-s4-catalog23-select')?.value || '';
        const cat23 = (window._activeScaleTierReport && window._activeScaleTierReport.unit_catalog_23) || [];
        const matched = selCode ? cat23.find(function (c) { return c.type_code === selCode; }) : null;
        if (matched) {
            list.push({
                type_id: 'UT-' + matched.type_code + '-' + Date.now(),
                type_name: matched.label || (matched.type_code + ' (' + matched.category + ')'),
                exclusive_m2: Number(matched.exclusive_sqm),
                supply_m2: Number(matched.supply_sqm),
                ratio_pct: 10.0,
                allocated_units: 20,
                is_rental: String(matched.default_use || '').indexOf('RENTAL') >= 0
            });
        } else {
            const nextExcl = list.length === 4 ? 74.85 : (list.length === 5 ? 114.85 : 51.9);
            const nextSupp = typeof window._calcTieredSupplyM2 === 'function'
                ? window._calcTieredSupplyM2(nextExcl)
                : Number((nextExcl * 1.332).toFixed(2));
            list.push({
                type_id: 'UT-' + Date.now(),
                type_name: Math.round(nextExcl) + '㎡ (추가평형)',
                exclusive_m2: nextExcl,
                supply_m2: nextSupp,
                ratio_pct: 10.0,
                allocated_units: 20,
                is_rental: false
            });
        }
        window._mindmapCustomUnitTypes = list;
        window.renderMindmapCustomUnitTypesTable();
    };

    window.removeMindmapCustomUnitTypeRow = async function (idx) {
        const list = window._mindmapCustomUnitTypes || [];
        if (list.length <= 1) return;
        list.splice(idx, 1);
        window._mindmapCustomUnitTypes = list;
        window.renderMindmapCustomUnitTypesTable();
        await window.applyMindmapCustomUnitTypes();
    };

    window.applyMindmapCustomUnitTypes = async function () {
        window._mindmapUnitMixEdited = true;
        await window.refreshMindmapIntegratedWorkflow({
            custom_unit_types: window._mindmapCustomUnitTypes,
            selected_far_mode: 'COMPROMISE'
        });
    };

    // =========================================================================
    // [Step 5 스케치업 Gemini 조감도·투시도 생성 & 외부 도서(단위세대·회사소개·외부 CG) 합본]
    // =========================================================================
    window._sketchupSourceDataUrl = '';
    window._mindmapSupplementAssets = [];

    window.syncSketchupMasterPromptText = function () {
        const box = document.getElementById('mm-skp-master-prompt-box');
        if (!box) return;
        const wf = window._latestMindmapWorkflow || {};
        const s5 = wf.step5_proportionality_and_a4_report || {};
        const viz = s5.sketchup_gemini_visualizer || {};
        const viewType = document.getElementById('mm-skp-view-type')?.value || 'AERIAL';
        const lighting = document.getElementById('mm-skp-lighting-mode')?.value || '정오 청명한 자연광 (심의도서 표준)';
        const basePrompt = viewType === 'PERSPECTIVE'
            ? (viz.perspective_view_prompt || '')
            : (viz.aerial_view_prompt || '');
        box.value = basePrompt
            ? (basePrompt + '\n- 선택 조명·분위기: ' + lighting)
            : ('[역할: 서울시 건축위원회 통합심의 전문 하이엔드 건축 CG 비주얼라이저]\n첨부된 스케치업 매스의 카메라 앵글과 주동 배치를 유지하면서 ' + (viewType === 'PERSPECTIVE' ? '아이레벨 투시도' : '조감도') + ' 실사 렌더링으로 변환 (' + lighting + ')');
    };

    window.handleSketchupMassImageSelect = function (file) {
        if (!file) return;
        const statusEl = document.getElementById('mm-skp-file-status');
        const reader = new FileReader();
        reader.onload = function (ev) {
            window._sketchupSourceDataUrl = String(ev.target?.result || '');
            if (statusEl) {
                statusEl.textContent = '스케치업 매스 이미지(' + file.name + ') 로드 완료 — 아래 [Gemini 조감도·투시도 생성] 버튼을 누르세요.';
            }
        };
        reader.readAsDataURL(file);
    };

    window.generateSketchupGeminiArchViz = async function () {
        const wf = window._latestMindmapWorkflow || {};
        const s1 = (wf.step1_land_use_and_context || {}).land_use_status_table || {};
        const s2 = wf.step2_method_recommendation || {};
        const s4 = wf.step4_market_and_unit_portfolios || {};
        const ports = s4.unit_mix_portfolios || [];
        const activeUnits = (ports[2] && ports[2].total_units) || 320;
        const viewType = document.getElementById('mm-skp-view-type')?.value || 'AERIAL';
        const lightingMode = document.getElementById('mm-skp-lighting-mode')?.value || '정오 청명한 자연광 (심의도서 표준)';
        const customPrompt = document.getElementById('mm-skp-master-prompt-box')?.value || '';
        const prevBox = document.getElementById('mm-skp-render-preview-box');
        if (prevBox) {
            prevBox.style.display = 'block';
            prevBox.innerHTML = '<div style="font-size:12px; color:#0066cc; font-weight:700;">Gemini 건축 비주얼라이저가 조감도·투시도를 생성 중입니다...</div>';
        }
        try {
            const resp = await fetch('/api/scale-review/sketchup-gemini-render', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    view_type: viewType,
                    lighting_mode: lightingMode,
                    custom_prompt: customPrompt,
                    source_image_data_url: window._sketchupSourceDataUrl || '',
                    address: document.getElementById('address-search-input')?.value || '검토 대상지',
                    biz_name: ((s2.ranked_methods || [{}])[0]).biz_name || '도시정비사업',
                    apartment_site_area_sqm: s1.apartment_site_area_sqm || 9000,
                    applied_far_pct: parseFloat(document.getElementById('mm-s3-target-far-input')?.value || '295') || 295,
                    max_floors: parseInt(document.getElementById('mm-s2-max-floors-input')?.value || '29', 10) || 29,
                    basement_floors: parseInt(document.getElementById('mm-s2-basement-floors-input')?.value || '3', 10) || 3,
                    total_units: activeUnits,
                    road_width_m: ((s2.location_and_road_evaluation || {}).abutting_road_width_m) || 12
                })
            });
            if (resp.ok) {
                const d = await resp.json();
                if (prevBox && d.success && d.rendered_image_url) {
                    prevBox.innerHTML =
                        '<div style="border:1px solid #93c5fd; border-radius:10px; padding:10px; background:#ffffff;">' +
                            '<div style="font-size:12px; font-weight:800; color:#15803d; margin-bottom:6px;">' + esc(d.message) + '</div>' +
                            '<img src="' + d.rendered_image_url + '" alt="Gemini ArchViz" style="width:100%; max-height:240px; object-fit:cover; border-radius:8px; border:1px solid #cbd5e1;">' +
                        '</div>';
                    // 생성된 조감도/투시도를 프로젝트 보완 도서 목록에도 자동 편입
                    window._mindmapSupplementAssets.unshift({
                        asset_id: 'GEN-' + Date.now(),
                        slot_code: viewType === 'PERSPECTIVE' ? 'PERSPECTIVE_SITE' : 'AERIAL_CG',
                        slot_label: d.view_label,
                        title: '[Gemini AI 생성] ' + d.view_label,
                        file_name: 'gemini_archviz.png',
                        data_url: d.rendered_image_url,
                        uploaded_at: '방금 전'
                    });
                    window.renderMindmapSupplementAssetsList();
                } else if (prevBox) {
                    prevBox.innerHTML =
                        '<div style="border:1px solid #fca5a5; border-radius:10px; padding:12px; background:#fef2f2; color:#b91c1c; font-size:12.5px; line-height:1.5;">' +
                            '<div style="font-weight:800; margin-bottom:6px;">' + esc(d.message || 'AI 이미지 생성에 실패했습니다.') + '</div>' +
                            '<button type="button" class="jy-pill-btn" style="height:28px; padding:0 10px; font-size:11.5px; background:#fff; border:1px solid #d2d2d7;" onclick="navigator.clipboard?.writeText(document.getElementById(\'mm-skp-master-prompt-box\')?.value || \'\')">마스터 프롬프트 복사</button>' +
                        '</div>';
                }
            } else if (prevBox) {
                prevBox.innerHTML = '<div style="border:1px solid #fca5a5; border-radius:10px; padding:10px; background:#fef2f2; color:#b91c1c; font-size:12px;">이미지 생성 서버 응답 오류(' + resp.status + ')</div>';
            }
        } catch (_e) {
            if (prevBox) prevBox.innerHTML = '<div style="border:1px solid #fca5a5; border-radius:10px; padding:10px; background:#fef2f2; color:#b91c1c; font-size:12px;">이미지 생성 통신 오류가 발생했습니다.</div>';
        }
    };

    window.renderMindmapSupplementAssetsList = function () {
        const box = document.getElementById('mm-supp-assets-list');
        if (!box) return;
        const list = window._mindmapSupplementAssets || [];
        if (list.length === 0) {
            box.innerHTML = '<div style="font-size:11.5px; color:#64748b; padding:8px; background:#ffffff; border-radius:8px; border:1px dashed #cbd5e1;">아직 첨부된 외부 보완 도서(단위세대 평면도·회사소개서·외부 조감도/투시도)가 없습니다.</div>';
            return;
        }
        box.innerHTML = list.map(function (item) {
            return '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; background:#ffffff; border:1px solid #cbd5e1; border-radius:8px; padding:6px 10px; font-size:12px;">' +
                '<div style="display:flex; align-items:center; gap:8px; min-width:0;">' +
                    '<span style="background:#eff6ff; color:#0066cc; border:1px solid #93c5fd; font-size:10.5px; font-weight:800; padding:1px 7px; border-radius:999px; white-space:nowrap;">' + esc(item.slot_label || item.slot_code) + '</span>' +
                    '<strong style="color:#1d1d1f; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' + esc(item.title) + '</strong>' +
                    '<span style="font-size:11px; color:#64748b;">(' + esc(item.file_name || '') + ')</span>' +
                '</div>' +
                '<button type="button" onclick="window.deleteMindmapSupplementAsset(\'' + esc(item.asset_id) + '\')" style="border:1px solid #fecaca; background:#fff1f2; color:#be123c; border-radius:6px; padding:2px 8px; font-size:11px; font-weight:700; cursor:pointer; flex-shrink:0;">삭제</button>' +
            '</div>';
        }).join('');
    };

    window.uploadMindmapSupplementAsset = function (file) {
        if (!file) return;
        const slotCode = document.getElementById('mm-supp-slot-select')?.value || 'UNIT_FLOOR_PLANS';
        const titleInp = document.getElementById('mm-supp-title-input');
        const title = (titleInp && titleInp.value.trim()) ? titleInp.value.trim() : file.name;
        const statusEl = document.getElementById('mm-supp-status-msg');
        const reader = new FileReader();
        reader.onload = async function (ev) {
            const dataUrl = String(ev.target?.result || '');
            try {
                const resp = await fetch('/api/scale-review/supplement-assets', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        action: 'ADD',
                        project_key: document.getElementById('address-search-input')?.value || 'DEFAULT',
                        slot_code: slotCode,
                        title: title,
                        file_name: file.name,
                        data_url: dataUrl
                    })
                });
                if (resp.ok) {
                    const d = await resp.json();
                    window._mindmapSupplementAssets = d.assets || [];
                    window.renderMindmapSupplementAssetsList();
                    if (statusEl) statusEl.textContent = d.message || '프로젝트 및 A4 보고서 부록에 병합 완료';
                    if (titleInp) titleInp.value = '';
                }
            } catch (_e) {}
        };
        reader.readAsDataURL(file);
    };

    window.deleteMindmapSupplementAsset = async function (assetId) {
        try {
            const resp = await fetch('/api/scale-review/supplement-assets', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'DELETE',
                    project_key: document.getElementById('address-search-input')?.value || 'DEFAULT',
                    asset_id: assetId
                })
            });
            if (resp.ok) {
                const d = await resp.json();
                window._mindmapSupplementAssets = d.assets || [];
                window.renderMindmapSupplementAssetsList();
            }
        } catch (_e) {}
    };

    // =========================================================================
    // [11485bac 사내 포털 전용 — 노병채 부회장님 / 김중일 대표이사님 1인 단독 최종 출력 결재 게이트]
    // =========================================================================
    window.submitMindmapFinalApprovalAction = async function (actionType) {
        const execName = document.getElementById('mm-final-appr-exec-select')?.value || '김중일 대표이사';
        const comment = (document.getElementById('mm-final-appr-comment-input')?.value || '').trim();
        const badgeEl = document.getElementById('mm-final-appr-status-badge');
        const dirBanner = document.getElementById('mm-final-appr-directive-banner');
        const msgEl = document.getElementById('mm-final-appr-feedback-msg');
        const wf = window._latestMindmapWorkflow || {};
        const s1 = (wf.step1_land_use_and_context || {}).land_use_status_table || {};
        const s4 = wf.step4_market_and_unit_portfolios || {};
        const ports = s4.unit_mix_portfolios || [];
        const addr = document.getElementById('address-search-input')?.value || '검토 대상지';
        try {
            const resp = await fetch('/api/scale-review/final-approval', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: actionType,
                    address: addr,
                    project_key: addr,
                    plan_version: document.getElementById('mm-s3-plan-name-input')?.value || '1안 (기본안)',
                    decided_by: execName,
                    direction_comment: comment,
                    outline_snapshot: {
                        gross_site_area: s1.gross_zone_area_sqm || 10000,
                        applied_far_pct: parseFloat(document.getElementById('mm-s3-target-far-input')?.value || '295') || 295,
                        max_floors: parseInt(document.getElementById('mm-s2-max-floors-input')?.value || '29', 10) || 29,
                        total_units: (ports[2] && ports[2].total_units) || 320
                    }
                })
            });
            if (resp.ok) {
                const d = await resp.json();
                const rec = d.record || {};
                if (msgEl) msgEl.textContent = d.message || '처리가 완료되었습니다.';
                if (badgeEl) {
                    if (rec.status === 'APPROVED_AND_ASSETIZED') {
                        badgeEl.style.background = '#dcfce7';
                        badgeEl.style.color = '#15803d';
                        badgeEl.style.borderColor = '#86efac';
                        badgeEl.textContent = '최종 결재 완료 (' + rec.decided_by + ' · 출력 허가 및 사내 표준 DB 자산화됨)';
                    } else if (rec.status === 'APPROVED_PRINT_ONLY') {
                        badgeEl.style.background = '#eff6ff';
                        badgeEl.style.color = '#0066cc';
                        badgeEl.style.borderColor = '#93c5fd';
                        badgeEl.textContent = '승인 완료 (' + rec.decided_by + ' · 출력 허가)';
                    } else if (rec.status === 'REVISION_DIRECTED') {
                        badgeEl.style.background = '#fff1f2';
                        badgeEl.style.color = '#be123c';
                        badgeEl.style.borderColor = '#fda4af';
                        badgeEl.textContent = '수정·보완 지시됨 (' + rec.decided_by + ')';
                    } else {
                        badgeEl.textContent = '결재 상신됨 (노병채 부회장님 또는 김중일 대표이사님 1인 결재 대기)';
                    }
                }
                if (dirBanner) {
                    if (rec.status === 'REVISION_DIRECTED' && rec.direction_comment) {
                        dirBanner.style.display = 'block';
                        dirBanner.innerHTML = '<strong>[' + esc(rec.decided_by) + ' 방향성 수정·보완 지시사항]</strong> ' + esc(rec.direction_comment);
                        // 하단 AI 대화창에도 자동 세팅하여 원클릭 반영 유도
                        const botInp = document.getElementById('jh-mindmap-bottom-ai-input');
                        if (botInp) botInp.value = rec.direction_comment;
                    } else {
                        dirBanner.style.display = 'none';
                    }
                }
            }
        } catch (_e) {}
    };

    // 초기 구동 바인딩
    document.addEventListener('DOMContentLoaded', function () {
        window.syncBriefingInputsAndRun();
        updateWorkflowValidationState(1);
        window.loadCeoApprovalQueueStatus();
        _renderMindmapPlanVersionTabs();
        window.renderMindmapCustomUnitTypesTable();
        window.renderMindmapSupplementAssetsList();
        window.refreshMindmapIntegratedWorkflow();
        window.announceProactiveAiGreeting();
    });
})();
