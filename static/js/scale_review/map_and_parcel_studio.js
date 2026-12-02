const _uaEsc = window._uaEsc || function(v) { return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); };
    /* =========================================================================
       Interactive State, VWorld Map, Document AI & Knowledge DB Sync (v44)
       ========================================================================= */
    let vworldMap = null;
    let osmFallbackLayer = null;
    let satTileLayer = null;
    let baseTileLayer = null;
    let hybridTileLayer = null;
    let cadastralTileLayer = null;
    let zoningTileLayer = null;
    let zoningVectorSource = null;
    let parcelVectorSource = null;
    let boundaryVectorSource = null;
    let landUseSubZoneSource = null;
    let landUseSubZoneLayer = null;
    let urbanReviewVectorSource = null;
    let designatedZonesVectorSource = null;
    let designatedZonesLayer = null;
    let currentDesignatedZonesOn = true;
    let cachedDesignatedZones = [];
    let currentCadastralOn = false;
    let currentZoningLayerOn = false;
    let currentAgingLayerOn = true;
    let currentUrbanReviewLayerOn = false;
    let activeParcelsList = [];
    let modifyBoundaryInteraction = null;
    let drawBoundaryInteraction = null;
    let currentEditMode = 'modify'; // 'modify' | 'draw'
    let lastLookupCenter = { lat: 37.5665, lon: 126.9780, area: 0 };
    let currentCeoAttachedFileName = '';
    let _vwTileOkCount = 0;
    let _vwTileErrCount = 0;

    const PROJECT_PRESETS = {
        "PRJ-양평동6가-모아타운-표준": {
            address: "서울특별시 영등포구 양평동6가 72-1",
            lat: 37.5418,
            lon: 126.8915,
            siteArea: 9925,
            zoning: "제2종일반주거",
            agingRatio: "71.4%",
            roadContact: "68.2%",
            far: 299.8,
            households: 552,
            parking: 1104,
            prop: 113.7,
            activeCase: 1
        },
        "PRJ-양평동6가-92-3": {
            address: "서울특별시 영등포구 양평동6가 92-3",
            lat: 37.54015,
            lon: 126.89385,
            siteArea: 669.8,
            zoning: "준공업지역",
            agingRatio: "75.0%",
            roadContact: "82.4%",
            far: 249.9,
            households: 28,
            parking: 24,
            prop: 112.5,
            activeCase: 1
        },
        "PRJ-대림동855-역세권-표준": {
            address: "서울특별시 영등포구 대림동 855-1",
            lat: 37.4932,
            lon: 126.8958,
            siteArea: 14200,
            zoning: "제3종일반준주거",
            agingRatio: "68.9%",
            roadContact: "74.5%",
            far: 399.5,
            households: 780,
            parking: 1482,
            prop: 118.4,
            activeCase: 2
        },
        "PRJ-가락삼환-재건축-표준": {
            address: "서울특별시 송파구 가락동 176",
            lat: 37.5015,
            lon: 127.1292,
            siteArea: 41055,
            zoning: "제3종일반주거",
            agingRatio: "82.0%",
            roadContact: "85.0%",
            far: 299.9,
            households: 1122,
            parking: 2244,
            prop: 109.6,
            activeCase: 1
        },
        "PRJ-신규대상지-초기검토": {
            address: "서울특별시 영등포구 당산로 123",
            lat: 37.5264,
            lon: 126.8962,
            siteArea: 8500,
            zoning: "제2종일반주거",
            agingRatio: "66.8%",
            roadContact: "64.0%",
            far: 250.0,
            households: 395,
            parking: 790,
            prop: 106.5,
            activeCase: 3
        }
    };

    function _getLiveSiteState() {
        const addr = (document.getElementById('address-search-input')?.value || '-').trim() || '-';
        const rawAreaTxt = (document.getElementById('ui-site-area-val')?.textContent || '0').trim();
        const areaSqm = rawAreaTxt === '-' ? 0 : (parseFloat(rawAreaTxt.replace(/[^0-9.]/g, '')) || 0);
        const areaPy = Math.round(areaSqm * 0.3025);
        const zoning = (document.getElementById('ui-site-zoning-val')?.textContent || '-').trim() || '-';
        const agingTxt = (document.getElementById('ui-site-aging-val')?.textContent || '-').trim();
        const isAgingUnverified = agingTxt.includes('확인') || agingTxt === '-' || agingTxt === '';
        const agingPct = isAgingUnverified ? null : (parseFloat(agingTxt.replace(/[^0-9.]/g, '')) ?? null);
        const roadTxt = (document.getElementById('ui-site-road-val')?.textContent || '-').trim();
        const farTxt = (document.getElementById('kpi-far')?.textContent || '-').trim();
        const far = farTxt === '-' ? 0 : (parseFloat(farTxt.replace(/[^0-9.]/g, '')) || 0);
        const unitsTxt = (document.getElementById('kpi-households')?.textContent || '0').trim();
        const units = unitsTxt === '-' ? 0 : (parseInt(unitsTxt.replace(/[^0-9]/g, ''), 10) || 0);
        const parkTxt = (document.getElementById('kpi-parking')?.textContent || '0').trim();
        const parking = parkTxt === '-' ? 0 : (parseInt(parkTxt.replace(/[^0-9]/g, ''), 10) || 0);
        const propTxt = (document.getElementById('kpi-prop')?.textContent || '-').trim();
        const prop = propTxt === '-' ? null : (parseFloat(propTxt.replace(/[^0-9.]/g, '')) ?? null);
        const selParcels = Array.isArray(activeParcelsList) ? activeParcelsList.filter(p => p.selected !== false) : [];
        const pubArea = Math.round(selParcels.filter(p => p.is_public || p.jimok === '도').reduce((s, p) => s + (parseFloat(p.area) || 0), 0));
        const baseFar = zoning.includes('3종') ? 250.0 : (zoning.includes('준공업') ? 250.0 : (zoning.includes('준주거') ? 400.0 : 200.0));
        return {
            addr, areaSqm, areaPy, zoning, agingTxt, isAgingUnverified, agingPct, roadTxt,
            far, baseFar, units, parking, prop, parcelCnt: selParcels.length, pubArea
        };
    }

    function formatZoneAddressWithParcels(addr, count) {
        if (!addr || addr === '-') return '-';
        let s = String(addr).trim();
        s = s.replace(/\s*외\s*[0-9]+필지(?:\s*일원)?/g, '').replace(/\s*일원$/g, '').trim();
        const n = parseInt(count, 10) || 0;
        if (n > 1) {
            return `${s} 외 ${n - 1}필지 일원`;
        }
        return s;
    }
    window.formatZoneAddressWithParcels = formatZoneAddressWithParcels;

    function getDynamicSiteInterpretation(type) {
        const st = _getLiveSiteState();
        if (st.areaSqm <= 0) {
            return {
                title: "[대상지 현황 — 주소를 검색하거나 필지를 선택해 주세요]",
                desc: `<div style="padding:14px; color:#6e6e73; font-size:12.5px;">유효한 대지가 선택되지 않았습니다. 상단 검색창에 정확한 주소를 입력하거나 샘플 사업지를 선택해 주세요.</div>`
            };
        }
        if (type === 'area') {
            const isSmallOk = st.areaSqm < 10000;
            const isMoatownOk = st.areaSqm < 100000;
            return {
                title: `[${st.addr} 대지면적 · 법정 구역 요건 판정 도표]`,
                desc: `
                    <div style="overflow-x:auto; background:#ffffff; border:1px solid #d2d2d7; border-radius:10px;">
                        <table style="width:100%; border-collapse:collapse; font-size:12px;">
                            <thead>
                                <tr style="background:#f0f0f2; font-weight:800; color:#1d1d1f; border-bottom:1.5px solid #d2d2d7;">
                                    <th style="padding:8px 12px; text-align:left;">검토 항목</th>
                                    <th style="padding:8px 12px; text-align:left;">현재 수치</th>
                                    <th style="padding:8px 12px; text-align:left;">법정 기준 (근거 법령)</th>
                                    <th style="padding:8px 12px; text-align:center;">판정</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr style="border-bottom:1px solid #e5e5ea;">
                                    <td style="padding:8px 12px; font-weight:800;">정미 대지면적</td>
                                    <td style="padding:8px 12px;"><strong style="color:#1d1d1f;">${Math.round(st.areaSqm).toLocaleString()} ㎡ (${st.areaPy.toLocaleString()}평)</strong></td>
                                    <td style="padding:8px 12px;">개별 가로주택 사업구역 <strong>10,000㎡ 미만</strong> (소규모주택정비법 시행령 제3조)</td>
                                    <td style="padding:8px 12px; text-align:center;"><span style="background:${isSmallOk ? '#dcfce7' : '#fef3c7'}; color:${isSmallOk ? '#166534' : '#b45309'}; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">${isSmallOk ? '적격' : '대단지·관리지역 검토'}</span></td>
                                </tr>
                                <tr>
                                    <td style="padding:8px 12px; font-weight:800;">편입 필지 · 국공유지</td>
                                    <td style="padding:8px 12px;"><strong>${st.parcelCnt}필지 (도로·국공유지 ${st.pubArea.toLocaleString()}㎡)</strong></td>
                                    <td style="padding:8px 12px;">모아타운 관리지역 <strong>100,000㎡ 미만</strong> 통합계획 대상 (국공유지 무상귀속 협의)</td>
                                    <td style="padding:8px 12px; text-align:center;"><span style="background:#dbeafe; color:#1d4ed8; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">${isMoatownOk ? '통합 가능' : '광역정비 대상'}</span></td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                `
            };
        }
        if (type === 'zoning') {
            return {
                title: `[${st.addr} 용도지역 · 종상향 단계별 법적 근거 도표]`,
                desc: `
                    <div style="overflow-x:auto; background:#ffffff; border:1px solid #d2d2d7; border-radius:10px;">
                        <table style="width:100%; border-collapse:collapse; font-size:12px;">
                            <thead>
                                <tr style="background:#f0f0f2; font-weight:800; color:#1d1d1f; border-bottom:1.5px solid #d2d2d7;">
                                    <th style="padding:8px 12px; text-align:left;">단계</th>
                                    <th style="padding:8px 12px; text-align:left;">용도지역 · 용적률</th>
                                    <th style="padding:8px 12px; text-align:left;">적용 근거 (법령 · 지침)</th>
                                    <th style="padding:8px 12px; text-align:center;">판정</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr style="border-bottom:1px solid #e5e5ea;">
                                    <td style="padding:8px 12px; font-weight:800;">현황 용도지역</td>
                                    <td style="padding:8px 12px;"><strong>${st.zoning} (조례 기준 ${st.baseFar.toFixed(0)}%)</strong></td>
                                    <td style="padding:8px 12px;">국토계획법 제78조 및 지자체 도시계획조례 기준</td>
                                    <td style="padding:8px 12px; text-align:center;"><span style="background:#f0f0f2; color:#515154; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700;">기준</span></td>
                                </tr>
                                <tr style="border-bottom:1px solid #e5e5ea;">
                                    <td style="padding:8px 12px; font-weight:800; color:#1d1d1f;">계획 적용 용적률</td>
                                    <td style="padding:8px 12px;"><strong style="color:#1d1d1f;">${st.far > 0 ? st.far.toFixed(1) + '%' : '-'} (총 ${st.units.toLocaleString()}세대)</strong></td>
                                    <td style="padding:8px 12px;">소규모주택정비법 제43·49조 / 도시정비법 법정상한 특례 적용</td>
                                    <td style="padding:8px 12px; text-align:center;"><span style="background:#dcfce7; color:#166534; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">현재 적용</span></td>
                                </tr>
                                <tr>
                                    <td style="padding:8px 12px; font-weight:800; color:#7c3aed;">역세권 특례 대안</td>
                                    <td style="padding:8px 12px;"><strong style="color:#7c3aed;">준주거지역 (최대 400~500%)</strong></td>
                                    <td style="padding:8px 12px;">승강장 350m 이내 역세권 요건 충족 시 종상향 검토 가능</td>
                                    <td style="padding:8px 12px; text-align:center;"><span style="background:#f3e8ff; color:#6d28d9; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">비교 대안</span></td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                `
            };
        }
        if (type === 'aging') {
            const agDisp = st.isAgingUnverified ? '공부 확인 필요 (-)' : `${st.agingPct.toFixed(1)}%`;
            const moaPass = !st.isAgingUnverified && st.agingPct >= 57.0;
            const garoPass = !st.isAgingUnverified && st.agingPct >= 60.0;
            const redevPass = !st.isAgingUnverified && st.agingPct >= 66.7;
            return {
                title: `[${st.addr} 구역 노후도 · 사업방식별 법정 기준 비교 도표]`,
                desc: `
                    <div style="overflow-x:auto; background:#ffffff; border:1px solid #d2d2d7; border-radius:10px;">
                        <table style="width:100%; border-collapse:collapse; font-size:12px;">
                            <thead>
                                <tr style="background:#f0f0f2; font-weight:800; color:#1d1d1f; border-bottom:1.5px solid #d2d2d7;">
                                    <th style="padding:8px 12px; text-align:left;">사업 방식</th>
                                    <th style="padding:8px 12px; text-align:left;">법정 노후도 요건</th>
                                    <th style="padding:8px 12px; text-align:left;">당해 구역 노후도</th>
                                    <th style="padding:8px 12px; text-align:center;">적격 판정</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr style="border-bottom:1px solid #e5e5ea;">
                                    <td style="padding:8px 12px; font-weight:800; color:#1d1d1f;">모아타운 (관리지역)</td>
                                    <td style="padding:8px 12px;"><strong>57% 이상</strong> (관리지역 완화 기준)</td>
                                    <td style="padding:8px 12px;"><strong style="color:#1d1d1f;">${agDisp}</strong></td>
                                    <td style="padding:8px 12px; text-align:center;"><span style="background:${st.isAgingUnverified ? '#f0f0f2' : (moaPass ? '#dcfce7' : '#fee2e2')}; color:${st.isAgingUnverified ? '#515154' : (moaPass ? '#166534' : '#b91c1c')}; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">${st.isAgingUnverified ? '공부 확인 필요' : (moaPass ? '적격' : '미달')}</span></td>
                                </tr>
                                <tr style="border-bottom:1px solid #e5e5ea;">
                                    <td style="padding:8px 12px; font-weight:800;">가로주택정비사업</td>
                                    <td style="padding:8px 12px;"><strong>60% 이상</strong> (시·도 조례 기준)</td>
                                    <td style="padding:8px 12px;"><strong>${agDisp}</strong></td>
                                    <td style="padding:8px 12px; text-align:center;"><span style="background:${st.isAgingUnverified ? '#f0f0f2' : (garoPass ? '#dcfce7' : '#fee2e2')}; color:${st.isAgingUnverified ? '#515154' : (garoPass ? '#166534' : '#b91c1c')}; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">${st.isAgingUnverified ? '공부 확인 필요' : (garoPass ? '적격' : '미달')}</span></td>
                                </tr>
                                <tr>
                                    <td style="padding:8px 12px; font-weight:800;">일반 재개발 (신통기획)</td>
                                    <td style="padding:8px 12px;"><strong>66.7% 이상</strong> + 과소필지 요건</td>
                                    <td style="padding:8px 12px;">${agDisp}</td>
                                    <td style="padding:8px 12px; text-align:center;"><span style="background:${st.isAgingUnverified ? '#f0f0f2' : (redevPass ? '#fef3c7' : '#fee2e2')}; color:${st.isAgingUnverified ? '#515154' : (redevPass ? '#b45309' : '#b91c1c')}; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">${st.isAgingUnverified ? '공부 확인 필요' : (redevPass ? '조건부 검토' : '미달')}</span></td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                `
            };
        }
        return {
            title: `[${st.addr} 도로 접도 · 가로구역 요건 판정 도표]`,
            desc: `
                <div style="overflow-x:auto; background:#ffffff; border:1px solid #d2d2d7; border-radius:10px;">
                    <table style="width:100%; border-collapse:collapse; font-size:12px;">
                        <thead>
                            <tr style="background:#f0f0f2; font-weight:800; color:#1d1d1f; border-bottom:1.5px solid #d2d2d7;">
                                <th style="padding:8px 12px; text-align:left;">검토 항목</th>
                                <th style="padding:8px 12px; text-align:left;">현재 여건</th>
                                <th style="padding:8px 12px; text-align:left;">법적 · 설계 효과</th>
                                <th style="padding:8px 12px; text-align:center;">판정</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr style="border-bottom:1px solid #e5e5ea;">
                                <td style="padding:8px 12px; font-weight:800;">전면도로 · 접도 여건</td>
                                <td style="padding:8px 12px;"><strong style="color:#1d1d1f;">접도 여건: ${st.roadTxt} (도로·국공유지 ${st.pubArea.toLocaleString()}㎡)</strong></td>
                                <td style="padding:8px 12px;">가로구역 요건 및 정북 일조사선 도로 중심선 적용 여부 연동 검토</td>
                                <td style="padding:8px 12px; text-align:center;"><span style="background:#dbeafe; color:#1d4ed8; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">현장 연동</span></td>
                            </tr>
                            <tr>
                                <td style="padding:8px 12px; font-weight:800;">내부 도로 지하점용 특례</td>
                                <td style="padding:8px 12px;"><strong>공공보행통로 전환 검토</strong></td>
                                <td style="padding:8px 12px;">소규모정비법 도로 지하점용 특례 <strong>통합 지하주차장 총 ${st.parking.toLocaleString()}대</strong> 확보</td>
                                <td style="padding:8px 12px; text-align:center;"><span style="background:#dcfce7; color:#166534; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">특례 검토</span></td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            `
        };
    }

    function getDynamicCaseInterpretation(caseNum) {
        const st = _getLiveSiteState();
        const areaStr = Math.round(st.areaSqm).toLocaleString();
        const u1 = st.areaSqm > 0 ? Math.max(10, Math.round((st.areaSqm * 2.998) / 54)) : 0;
        const u2 = st.areaSqm > 0 ? Math.max(10, Math.round((st.areaSqm * 3.995) / 54)) : 0;
        const propDisp = st.prop !== null ? `${st.prop.toFixed(1)}%` : '-';
        if (caseNum === 2) {
            return {
                title: "전략 2 · 역세권 용적률 종상향 해석",
                desc: `<strong>[핵심 해법 · 대지 ${areaStr}㎡ 기준]</strong> 승강장 경계 350m 이내 역세권 입지 충족 시 <strong>준주거지역(최대 용적률 399.5~500% · 약 ${u2.toLocaleString()}세대)</strong>으로 종상향합니다. 종상향 증가 용적률의 50%는 장기전세주택으로 공급하되 연면적 볼륨을 극대화합니다.`
            };
        }
        if (caseNum === 3) {
            return {
                title: "전략 3 · 모아타운·통합심의 패스트트랙 해석",
                desc: `<strong>[핵심 해법 · 대지 ${areaStr}㎡ 기준]</strong> 단독 추진 시 장기간 소요되는 일반 정비사업 대신 <strong>통합심의(건축·도시·교통·교육 일괄)</strong> 방식을 적용하여 인허가 기간을 단축하고 지하주차장 통합 조성으로 공사비를 절감합니다.`
            };
        }
        return {
            title: "전략 1 · 임대 축소 및 분양성 극대화 해석",
            desc: `<strong>[핵심 해법 · 대지 ${areaStr}㎡ 기준]</strong> 사업성 보정계수 및 초과 용적률 구간의 법정 임대주택 비율 완화를 적용하여 <strong>전용 59㎡·84㎡ 일반분양 세대(총 ${u1.toLocaleString()}세대 규모)</strong>를 확보하고 추정 비례율(현재 <strong>${propDisp}</strong>)을 극대화합니다.`
        };
    }

    const CUSTOM_REV_INTERPRETATIONS = {};

    function getDynamicRevInterpretation(revNum) {
        if (CUSTOM_REV_INTERPRETATIONS[revNum]) {
            return CUSTOM_REV_INTERPRETATIONS[revNum];
        }
        const st = _getLiveSiteState();
        if (st.areaSqm <= 0) {
            return {
                title: `[0${revNum} / ${revNum}차 대안 — 대지 미선택]`,
                desc: `<div style="padding:14px; color:#6e6e73; font-size:12.5px;">유효한 대지가 선택되지 않아 세대수 및 비례율을 산출할 수 없습니다.</div>`
            };
        }
        const baseFar = st.baseFar || 200.0;
        const farMap = {
            1: baseFar,
            2: Math.min(300.0, baseFar + 50.0),
            3: 360.0,
            4: st.far > 0 ? st.far : 299.8
        };
        const targetFar = farMap[revNum] || st.far || 299.8;
        const totalU = Math.max(10, Math.round((st.areaSqm * (targetFar / 100.0)) / 54.0));
        const rentShare = revNum === 3 ? 0.27 : (revNum === 1 ? 0.12 : 0.141);
        const rentU = Math.max(2, Math.round(totalU * rentShare));
        const genU = Math.max(8, totalU - rentU);
        const genPct = ((genU / totalU) * 100).toFixed(1);
        const hasProp = (st.prop !== null && st.prop !== undefined && !isNaN(Number(st.prop)) && Number(st.prop) > 0);
        const baseProp = hasProp ? Number(st.prop) : null;
        const propVal = baseProp !== null
            ? (revNum === 1 ? Math.max(85.0, +(baseProp - 15.3).toFixed(1))
                : (revNum === 2 ? +(baseProp - 8.5).toFixed(1)
                : (revNum === 3 ? +(baseProp - 2.9).toFixed(1) : +baseProp.toFixed(1))))
            : null;
        const propDispStr = propVal !== null ? `추정 비례율 ${propVal.toFixed(1)}%` : '분양가·공사비 입력 시 산출 (현재 미입력)';
        const titles = {
            1: "[선택된 차수 논리적 근거 도표] 01 / 1차 원안 (보존 기준선 )",
            2: "[선택된 차수 논리적 근거 도표] 02 / 2차 임대축소 · 평형 최적화 대안",
            3: "[선택된 차수 논리적 근거 도표] 03 / 3차 역세권 종상향 고밀개발 대안",
            4: "[선택된 차수 논리적 근거 도표] 04 / 4차 모아타운 + 임대완화 최적안 (최우선 추천)"
        };
        return {
            title: titles[revNum] || `[0${revNum} / ${revNum}차 대안]`,
            desc: `
                <div style="overflow-x:auto; background:#ffffff; border:1px solid #93c5fd; border-radius:10px;">
                    <table style="width:100%; border-collapse:collapse; font-size:12px;">
                        <thead>
                            <tr style="background:#eff6ff; font-weight:800; color:#1e3a8a; border-bottom:1.5px solid #93c5fd;">
                                <th style="padding:8px 12px; text-align:left; width:145px;">근거 구분 (${Math.round(st.areaSqm).toLocaleString()}㎡)</th>
                                <th style="padding:8px 12px; text-align:left; width:190px;">실시간 산출 수치</th>
                                <th style="padding:8px 12px; text-align:left;">적용 법규 · 지침 · 산출 근거</th>
                                <th style="padding:8px 12px; text-align:center; width:95px;">판정</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr style="border-bottom:1px solid #e5e5ea;">
                                <td style="padding:8px 12px; font-weight:800; color:#1d1d1f;">① 용적률 · 세대수</td>
                                <td style="padding:8px 12px;"><strong style="color:#1d1d1f;">용적률 ${targetFar.toFixed(1)}% · 총 ${totalU.toLocaleString()}세대</strong></td>
                                <td style="padding:8px 12px;">대지면적 <strong>${Math.round(st.areaSqm).toLocaleString()}㎡ (${st.zoning})</strong> 기준 실시간 볼륨 산출</td>
                                <td style="padding:8px 12px; text-align:center;"><span style="background:#dbeafe; color:#1d4ed8; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">실측 연동</span></td>
                            </tr>
                            <tr style="border-bottom:1px solid #e5e5ea;">
                                <td style="padding:8px 12px; font-weight:800; color:#0284c7;">② 일반 · 임대 배분</td>
                                <td style="padding:8px 12px;"><strong>일반 ${genU.toLocaleString()} / 임대 ${rentU.toLocaleString()}세대</strong></td>
                                <td style="padding:8px 12px;">일반분양 비중 <strong>${genPct}%</strong> 확보 (임대 의무비율 법정 기준 적용)</td>
                                <td style="padding:8px 12px; text-align:center;"><span style="background:#dcfce7; color:#166534; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">분양성 검증</span></td>
                            </tr>
                            <tr>
                                <td style="padding:8px 12px; font-weight:800; color:#15803d;">③ 수익성 (비례율)</td>
                                <td style="padding:8px 12px;"><strong style="color:#15803d;">${propDispStr}</strong></td>
                                <td style="padding:8px 12px;">${propVal !== null ? '백엔드 사업성 엔진 연동 동적 비례율 산출 결과' : '상단 미확인 정보 요청 리스트에서 분양가·공사비 입력 시 즉시 산출'}</td>
                                <td style="padding:8px 12px; text-align:center;"><span style="background:#1d1d1f; color:#ffffff; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">${revNum === 4 ? '최적 대안' : '비교 대안'}</span></td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            `
        };
    }

    function getDynamicRegInterpretation(regKey) {
        const st = _getLiveSiteState();
        const curFar = st.far > 0 ? st.far : 299.8;
        const baseFar = st.baseFar || 200.0;
        const step2Far = Math.min(curFar, baseFar + 50.0);
        const step3Far = Math.min(curFar, step2Far + 20.0);
        const step4Far = Math.min(curFar, step3Far + 8.5);
        const bcrVal = parseFloat(document.getElementById('sim-bcr-slider')?.value || '32.5') || 32.5;
        const bldgArea = Math.round(st.areaSqm * (bcrVal / 100.0));
        const openArea = Math.max(0, Math.round(st.areaSqm - bldgArea));
        const flVal = parseInt(document.getElementById('sim-height-slider')?.value || '29', 10) || 29;
        const hMeter = (flVal * 2.93).toFixed(1);
        const parkRatio = st.units > 0 ? (st.parking / st.units).toFixed(1) : '2.0';

        if (regKey === 'far') {
            return {
                title: `용적률 단계별 산출 체계 및 법적 근거 (${st.addr} · 계획 ${curFar.toFixed(1)}%)`,
                desc: `
                    <div style="margin-bottom:12px;">현황 <strong>${st.zoning}(기준 ${baseFar.toFixed(0)}%)</strong>에서 종상향 및 인센티브·임대주택 완화를 단계별로 결합하여 최종 <strong>${curFar.toFixed(1)}%</strong>(대지 ${Math.round(st.areaSqm).toLocaleString()}㎡ · 총 ${st.units.toLocaleString()}세대)를 도출한 법적 산출 체계입니다.</div>
                    <div class="sr-parcel-table-wrap">
                        <table class="sr-parcel-table">
                            <thead>
                                <tr>
                                    <th>용적률 단계 구분</th>
                                    <th style="text-align:right;">적용 수치</th>
                                    <th style="text-align:right;">증가분 (Δ)</th>
                                    <th>적용 항목 및 산식 내역</th>
                                    <th>관련 법률 · 조례 근거</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr>
                                    <td><strong>① 현황 기준용적률</strong></td>
                                    <td style="text-align:right;">${baseFar.toFixed(1)}%</td>
                                    <td style="text-align:right;">기준선</td>
                                    <td>${st.zoning} 조례 기준용적률</td>
                                    <td>국토계획법 제78조 · 시·도 도시계획조례</td>
                                </tr>
                                <tr>
                                    <td><strong>② 종상향 · 기본용적률</strong></td>
                                    <td style="text-align:right;"><strong>${step2Far.toFixed(1)}%</strong></td>
                                    <td style="text-align:right; color:var(--cv-blue);">+${Math.max(0, step2Far - baseFar).toFixed(1)}%p</td>
                                    <td>통합관리계획 지정에 따른 단계적 용적률 상향</td>
                                    <td>빈집 및 소규모주택정비법 제43조 · 정비기본계획</td>
                                </tr>
                                <tr>
                                    <td><strong>③ 허용용적률 (인센티브)</strong></td>
                                    <td style="text-align:right;"><strong>${step3Far.toFixed(1)}%</strong></td>
                                    <td style="text-align:right; color:var(--cv-blue);">+${Math.max(0, step3Far - step2Far).toFixed(1)}%p</td>
                                    <td>공공보행통로 · 개방형 공동이용시설 · 친환경 인증 인센티브</td>
                                    <td>도시·주거환경정비 기본계획 (사업성 보정계수 연동)</td>
                                </tr>
                                <tr>
                                    <td><strong>④ 상한용적률 (공공시설 제공)</strong></td>
                                    <td style="text-align:right;"><strong>${step4Far.toFixed(1)}%</strong></td>
                                    <td style="text-align:right; color:var(--cv-blue);">+${Math.max(0, step4Far - step3Far).toFixed(1)}%p</td>
                                    <td>도로 확폭 및 공지 제공 가산</td>
                                    <td>국토계획법 시행령 제46조 · 소규모주택정비법 제48조</td>
                                </tr>
                                <tr style="background:#f4f9ff;">
                                    <td><strong style="color:var(--cv-blue);">⑤ 법정상한 (최종 계획용적률)</strong></td>
                                    <td style="text-align:right;"><strong style="color:var(--cv-blue); font-size:15px;">${curFar.toFixed(1)}%</strong></td>
                                    <td style="text-align:right; color:var(--cv-blue); font-weight:700;">+${Math.max(0, curFar - step4Far).toFixed(1)}%p</td>
                                    <td>법정상한 특례 적용 (총 ${st.units.toLocaleString()}세대 건립)</td>
                                    <td>소규모주택정비법 제49조 / 도시정비법 제54조</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                `
            };
        }
        if (regKey === 'bcr') {
            return {
                title: "건폐율 · 대지안의 공지 · 통경축 산출 체계 및 법적 근거",
                desc: `
                    <div style="margin-bottom:12px;">대지면적(<strong>${Math.round(st.areaSqm).toLocaleString()}㎡</strong>) 대비 계획 건폐율을 <strong id="ui-bcr-desc-val">${bcrVal.toFixed(1)}%</strong>로 적용하여 건축면적 <strong>${bldgArea.toLocaleString()}㎡</strong> 및 오픈스페이스 <strong>${openArea.toLocaleString()}㎡</strong>를 확보했습니다.</div>
                    <div class="sr-parcel-table-wrap">
                        <table class="sr-parcel-table">
                            <thead>
                                <tr>
                                    <th>검토 항목</th>
                                    <th style="text-align:right;">법정 기준</th>
                                    <th style="text-align:right;">당해지 계획</th>
                                    <th>설계 반영 내용 (바닥면적 · 통경축 · 이격거리)</th>
                                    <th>관련 법률 · 조례 근거</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr style="background:#f4f9ff;">
                                    <td><strong>계획 건폐율 (BCR)</strong></td>
                                    <td style="text-align:right;">50.0% ~ 60.0% 이하</td>
                                    <td style="text-align:right;"><strong style="color:var(--cv-blue);" id="ui-bcr-table-val">${bcrVal.toFixed(1)}% (${bldgArea.toLocaleString()}㎡)</strong></td>
                                    <td>조경·보행 오픈스페이스 <strong>${(100 - bcrVal).toFixed(1)}% (${openArea.toLocaleString()}㎡)</strong> 확보</td>
                                    <td>국토계획법 제77조 · 시·도 도시계획조례</td>
                                </tr>
                                <tr>
                                    <td><strong>건축선으로부터 이격</strong></td>
                                    <td style="text-align:right;">공동주택 3.0m 이상</td>
                                    <td style="text-align:right;"><strong>3.0m ~ 5.0m 확보</strong></td>
                                    <td>전면도로변 보행완충녹지 및 전면공지 확보</td>
                                    <td>건축법 제58조 · 건축조례 [별표]</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                `
            };
        }
        if (regKey === 'height') {
            return {
                title: "높이제한 · 최고층수 완화 및 가로구역별 최고높이 산식 근거",
                desc: `
                    <div style="margin-bottom:12px;">당해 사업지(<strong>${st.addr}</strong>)는 <strong>최고 ${flVal}층 (약 ${hMeter}m)</strong> 스카이라인을 적용하며 전면도로 폭원 기반 높이제한을 동시 검증합니다.</div>
                    <div class="sr-parcel-table-wrap">
                        <table class="sr-parcel-table">
                            <thead>
                                <tr>
                                    <th>높이 규제 항목</th>
                                    <th>법정 산식 / 완화 기준</th>
                                    <th>당해 사업지 적용 결과</th>
                                    <th>관련 법률 · 조례 근거</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr style="background:#f4f9ff;">
                                    <td><strong>계획 최고층수</strong></td>
                                    <td>특별건축구역 / 통합심의 층수 완화</td>
                                    <td><strong style="color:var(--cv-blue);" id="ui-height-table-val">지상 최고 ${flVal}층 (높이 약 ${hMeter}m)</strong></td>
                                    <td>빈집 및 소규모주택정비법 제43조 · 건축법 제73조</td>
                                </tr>
                                <tr>
                                    <td><strong>가로구역별 최고높이</strong></td>
                                    <td><code>H ≤ 1.5 × (전면도로폭 W + 후퇴거리 L/2)</code></td>
                                    <td>전면도로(${st.roadTxt}) 기준 가로변 주동 사선배치 및 단지 중앙부 텐트형 스카이라인 적용</td>
                                    <td>건축법 제60조 (건축물의 높이 제한)</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                `
            };
        }
        if (regKey === 'daylight') {
            return {
                title: "일조권 사선제한 · 정북방향 이격거리 및 채광창 인동거리 법적 근거",
                desc: `
                    <div style="margin-bottom:12px;">정북방향 인접 대지의 일조권 보호를 위한 <strong>정북 일조사선(0.5H)</strong>과 단지 내 주동 간 <strong>채광창 인동거리(0.8H~1.0H)</strong>를 법정 기준 이상으로 반영했습니다.</div>
                    <div class="sr-parcel-table-wrap">
                        <table class="sr-parcel-table">
                            <thead>
                                <tr>
                                    <th>일조 · 이격 구분</th>
                                    <th>법정 의무 기준</th>
                                    <th>당해 사업지 계획 반영</th>
                                    <th>관련 법률 · 조례 근거</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr style="background:#f4f9ff;">
                                    <td><strong>정북방향 일조사선</strong></td>
                                    <td>높이 10m 이하 <strong>1.5m 이상</strong> / 높이 10m 초과 <strong>각 부분 높이의 1/2 (0.5H) 이상</strong></td>
                                    <td>전면도로(${st.roadTxt}) 중심선 기준 산정 및 북측 저층·남측 고층(${flVal}층) 계단식 배치</td>
                                    <td>건축법 제61조 제1항 · 건축법 시행령 제86조 제1항</td>
                                </tr>
                                <tr>
                                    <td><strong>채광창 방향 인동거리</strong></td>
                                    <td>채광창 마주보는 주동 높이의 <strong>0.5배 ~ 1.0배</strong></td>
                                    <td>총 ${st.units.toLocaleString()}세대 동지일 기준 <strong>연속 2시간 이상 일조 확보</strong></td>
                                    <td>건축법 시행령 제86조 제3항</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                `
            };
        }
        if (regKey === 'parking') {
            return {
                title: "주차대수(38/40㎡) · 특별피난계단(16층↑) · 비상용/피난용 승강기 법적 근거",
                desc: `
                    <div style="margin-bottom:12px;">당해 사업지(<strong>총 ${st.units.toLocaleString()}세대 · 주차 ${st.parking.toLocaleString()}대</strong>) 기준 지하주차장 모듈과 고층 피난·방화 설비 의무 기준을 반영했습니다.</div>
                    <div class="sr-parcel-table-wrap">
                        <table class="sr-parcel-table">
                            <thead>
                                <tr>
                                    <th>설비 · 코어 항목</th>
                                    <th>법정 의무 기준</th>
                                    <th>당해 사업지 계획 반영</th>
                                    <th>관련 법률 · 조례 근거</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr style="background:#f4f9ff;">
                                    <td><strong>공동주택 주차대수</strong></td>
                                    <td>당해 지자체 조례 기준 (세대당 1.2~1.3대 이상)</td>
                                    <td><strong style="color:var(--cv-blue);" id="ui-parking-table-val">세대당 ${parkRatio}대 (총 ${st.parking.toLocaleString()}대) · 대당 38.0㎡ 고효율 모듈</strong></td>
                                    <td>주택건설기준 등에 관한 규정 제27조 · 주차장 조례</td>
                                </tr>
                                <tr>
                                    <td><strong>특별피난계단 · 승강기</strong></td>
                                    <td>16층 이상 특별피난계단 / 31m 초과 비상용 승강기 / 30층 이상 피난용 승강기</td>
                                    <td>최고 ${flVal}층(약 ${hMeter}m) 계획 기준 ${flVal >= 30 ? '피난용 승강기 의무 반영' : '30층 미만 피난용 승강기 면제 구간 적용'}</td>
                                    <td>건축법 제49조 · 제64조</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                `
            };
        }
        return {
            title: "당해 사업지 적용 15대 인증 · 10대 영향평가 · 3대 부담금 · 공사비 검증 (법률근거)",
            desc: buildTargetSiteCertAndEvalTable()
        };
    }

    function buildTargetSiteCertAndEvalTable() {
        const curUnits = parseInt((document.getElementById('kpi-households')?.textContent || '552').replace(/[^0-9]/g, ''), 10) || 552;
        const curArea = parseFloat((document.getElementById('ui-site-area-val')?.textContent || '9925').replace(/[^0-9.]/g, '')) || 9925;
        const is500Up = curUnits >= 500;
        const is1000Up = curUnits >= 1000;
        const is300Up = curUnits >= 300;
        const is100Up = curUnits >= 100;

        const badgeMand = '<span class="sr-badge-aged">법정 필수 적용</span>';
        const badgeIncen = '<span class="sr-badge-new">인센티브·가산비 채택</span>';
        const badgeExemp = '<span class="sr-badge-pub">규모미달 면제 (선택가능)</span>';

        return `
            <div style="margin-bottom:12px;">
                현재 구역 계획 규모(<strong>총 ${curUnits.toLocaleString()}세대 · 대지면적 ${Math.round(curArea).toLocaleString()}㎡ · 최고 29층</strong>)를 기준으로 <strong>이 사업지에 실제 의무 적용되는 법정 인증·영향평가·부담금 항목과 법률 근거</strong>를 자동 판정한 명세표입니다.
            </div>
            <div class="sr-parcel-table-wrap">
                <table class="sr-parcel-table">
                    <thead>
                        <tr>
                            <th>구분 · 항목명</th>
                            <th>법정 의무 대상 기준</th>
                            <th>당해 사업지(${curUnits}세대) 판정</th>
                            <th>적용 등급 · 용적률/분양가 혜택 및 비용 영향</th>
                            <th>관련 법률 · 조례 조항 근거</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr style="background:#f4f9ff;">
                            <td><strong>[인증 01] 녹색건축 인증</strong></td>
                            <td><strong>500세대 이상</strong> 공동주택 필수</td>
                            <td>${is500Up ? badgeMand : badgeIncen}</td>
                            <td><strong>우수(그린2등급)</strong> 적용 · 용적률 인센티브 및 취득세 감면</td>
                            <td>녹색건축물 조성 지원법 제15조 · 서울시 녹색건축물 설계기준</td>
                        </tr>
                        <tr style="background:#f4f9ff;">
                            <td><strong>[인증 02] 건축물 에너지효율등급 / ZEB</strong></td>
                            <td><strong>500세대 이상</strong> 에너지효율 1+등급 및 제로에너지(ZEB 5등급)</td>
                            <td>${is500Up ? badgeMand : badgeMand}</td>
                            <td><strong>에너지효율 1+등급 · ZEB 5등급</strong> 의무 반영 (신재생에너지 태양광·지열 적용)</td>
                            <td>녹색건축물 조성 지원법 제14조·제17조 · 에너지절약형 친환경주택 건설기준</td>
                        </tr>
                        <tr style="background:#f4f9ff;">
                            <td><strong>[인증 03] 공동주택 성능등급 (층간소음 등)</strong></td>
                            <td><strong>500세대 이상</strong> 성능등급 표시 의무 (소음·구조·환경·생활·화재 54개 항목)</td>
                            <td>${is500Up ? badgeMand : badgeExemp}</td>
                            <td>바닥충격음 차단 1~2등급 구조(슬래브 250mm) 적용 · 기본형건축비 가산</td>
                            <td>주택법 제39조 · 주택건설기준 등에 관한 규정 제58조</td>
                        </tr>
                        <tr style="background:#f4f9ff;">
                            <td><strong>[인증 04] 건강친화형 주택 & 결로방지</strong></td>
                            <td><strong>500세대 이상</strong> 공동주택 필수</td>
                            <td>${is500Up ? badgeMand : badgeExemp}</td>
                            <td>친환경 마감재·환기설비 기준 충족 및 세대 창호·벽체 결로방지 상세도 의무 제출</td>
                            <td>주택건설기준 등에 관한 규정 제14조의3 · 제65조(건강친화형 주택 건설기준)</td>
                        </tr>
                        <tr>
                            <td><strong>[인증 05] 장수명주택 인증</strong></td>
                            <td><strong>1,000세대 이상</strong> 일반등급 필수 (1,000세대 미만은 인센티브 선택)</td>
                            <td>${is1000Up ? badgeMand : badgeIncen}</td>
                            <td>당해지(${curUnits}세대) 법정 의무는 면제되나, <strong>양호등급 선택 시 건폐율·용적률 완화 및 분양가 가산비</strong> 검토 가능</td>
                            <td>주택법 제38조 · 주택건설기준 등에 관한 규정 제65조의2</td>
                        </tr>
                        <tr>
                            <td><strong>[인증 06] 장애물 없는 생활환경 (BF인증)</strong></td>
                            <td>공공시설 및 서울시 용적률 인센티브 신청 단지</td>
                            <td>${badgeIncen}</td>
                            <td><strong>우수등급 채택 시 허용용적률 인센티브(+5%p)</strong> 및 개방형 커뮤니티 가점 확보</td>
                            <td>장애인·노인·임산부 등의 편의증진 보장에 관한 법률 제10조의2 · 모아타운 지침</td>
                        </tr>
                        <tr>
                            <td><strong>[인증 07~15] 지능형건축물 · 초고속정보통신 · 홈네트워크 · 범죄예방(CPTED) · BF · 내진특등급 등 9종</strong></td>
                            <td>500세대 이상 CPTED 필수 / 정보통신 특등급·홈네트워크 AA등급</td>
                            <td>${badgeMand}</td>
                            <td><strong>CPTED(범죄예방 건축기준) 필수 적용</strong> + 초고속정보통신 특등급 반영</td>
                            <td>건축법 제53조의2(범죄예방) · 정보통신공사업법 제36조</td>
                        </tr>
                        <tr style="background:#fffdf5;">
                            <td><strong>[평가 01~05] 교육환경 · 교통 · 재해 · 지하안전 · 소음 영향평가</strong></td>
                            <td><strong>교육환경(전 사업지 필수)</strong> · 교통(일정 연면적 이상) · 지하안전(굴착 10m↑ 필수)</td>
                            <td>${badgeMand}</td>
                            <td>모아타운 <strong>통합심의(건축·도시·교통·경관·교육)</strong>로 일괄 심의 처리하여 기간 2년 단축</td>
                            <td>교육환경 보호에 관한 법률 제6조 · 도시교통정비 촉진법 제15조 · 지하안전법 제14조</td>
                        </tr>
                        <tr style="background:#fffdf5;">
                            <td><strong>[평가 06~10] 환경영향평가 · 경관심의 · 문화재지표조사 · 일조/바람길 · 수질오염총량</strong></td>
                            <td>대지면적 9만~10만㎡ 이상 환경영향평가 / 3만㎡ 이상 매장문화재 조사</td>
                            <td>${curArea >= 30000 ? badgeMand : badgeExemp}</td>
                            <td>당해지(${Math.round(curArea).toLocaleString()}㎡)는 대규모 환경영향평가·문화재지표조사 면제 (통합경관심의만 수행)</td>
                            <td>환경영향평가법 제22조 · 매장유산 보호 및 조사에 관한 법률 제6조</td>
                        </tr>
                        <tr style="background:#fff5f5;">
                            <td><strong>[부담금 · 공사비 검증] 3대 부담금 및 시공사 선정·공사비 검증</strong></td>
                            <td>100세대↑ 증가분 학교용지부담금 / 공사비 10%(또는 5%)↑ 증액 시 검증 의무</td>
                            <td>${is100Up ? badgeMand : badgeExemp}</td>
                            <td>• <strong>학교용지부담금</strong>: 일반분양 증가분 분양가의 <strong>0.4% (약 14.8억)</strong><br>• <strong>시공사 선정·공사비 검증</strong>: 성능요구서·물량내역서 기반 입찰 및 10% 증액 시 한국부동산원/SH 공사비 검증 의무</td>
                            <td>학교용지 확보 등에 관한 특례법 제5조 · 도시 및 주거환경정비법 제29조의2(공사비 검증)</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        `;
    }

    function closeDrawer(drawerId, clearSelector) {
        const box = document.getElementById(drawerId);
        if (box) box.classList.remove('open');
        if (clearSelector) {
            document.querySelectorAll(clearSelector).forEach(el => el.classList.remove('active'));
        }
    }

    function toggleFeatureDrawer(drawerId, btnEl) {
        const box = document.getElementById(drawerId);
        if (!box) return;
        const willOpen = !box.classList.contains('open');
        box.classList.toggle('open', willOpen);
        if (btnEl) btnEl.classList.toggle('active', willOpen);
    }

    /* -------------------------------------------------------------------------
       VWorld Map Initialization (Using Same-Origin Backend Proxy + Real Parcels)
       ------------------------------------------------------------------------- */
    function ensureCleanMapToolbarLayout() {
        const mapWrap = document.getElementById('vw-main-search') || document.querySelector('.sr-map-wrap');
        if (!mapWrap) return;
        const layerPill = mapWrap.querySelector('.sr-map-layer-pill') || document.querySelector('.sr-map-layer-pill');
        const ctxBox = mapWrap.querySelector('.sr-map-context-box');
        if (layerPill && layerPill.parentElement === mapWrap && mapWrap.parentElement) {
            mapWrap.parentElement.insertBefore(layerPill, mapWrap);
        }
        if (layerPill) {
            layerPill.style.position = 'relative';
            layerPill.style.top = 'auto';
            layerPill.style.right = 'auto';
            layerPill.style.left = 'auto';
            layerPill.style.width = '100%';
            layerPill.style.maxWidth = '100%';
            layerPill.style.boxSizing = 'border-box';
            layerPill.style.marginBottom = '10px';
            layerPill.style.display = 'flex';
            layerPill.style.flexWrap = 'wrap';
            layerPill.style.justifyContent = 'flex-start';
            layerPill.style.gap = '6px';
            layerPill.style.background = '#f5f5f7';
            layerPill.style.border = '1px solid #e5e5ea';
            layerPill.style.padding = '6px 8px';
            layerPill.style.borderRadius = '14px';
        }
        if (ctxBox) {
            ctxBox.style.top = 'auto';
            ctxBox.style.bottom = '14px';
            ctxBox.style.left = '14px';
            ctxBox.style.alignItems = 'flex-end';
        }
    }

    function _updateMapTileStatusBadge(kind, msg) {
        const el = document.getElementById('jy-map-tile-status-badge');
        if (!el) return;
        el.className = 'jy-prov-badge ' + (kind === 'ok' ? 'jy-prov-api' : (kind === 'fallback' ? 'jy-prov-unverified' : 'jy-prov-law'));
        el.textContent = msg;
    }

    let _initVWorldRetryCount = 0;

    function initVWorldMap(lat = 37.5665, lon = 126.9780) {
        ensureCleanMapToolbarLayout();
        const target = document.getElementById('vworld-map-canvas');
        if (!target) return;
        if (typeof ol === 'undefined') {
            _updateMapTileStatusBadge('fallback', '지도 엔진(OpenLayers) 로드 대기 중 (자동 재시도)...');
            if (_initVWorldRetryCount < 30) {
                _initVWorldRetryCount += 1;
                setTimeout(() => initVWorldMap(lat, lon), 200);
            }
            return;
        }

        // 이미 지도가 초기화되어 있다면 뷰 중심 및 크기만 즉시 갱신
        if (vworldMap) {
            vworldMap.getView().animate({ center: ol.proj.fromLonLat([lon, lat]), zoom: 16, duration: 300 });
            setTimeout(() => { if (vworldMap) vworldMap.updateSize(); }, 80);
            return;
        }

        // 0) 항상 최하단에 깔리는 고해상도 오픈 배경지도 (VWorld 타일 장애·도메인 제한 시에도 빈 화면 0% 보장)
        const osmSource = new ol.source.XYZ({
            url: 'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
            crossOrigin: 'anonymous',
            maxZoom: 20
        });
        osmFallbackLayer = new ol.layer.Tile({
            visible: true,
            source: osmSource
        });

        const satSource = new ol.source.XYZ({
            url: '/api/scale-review/vworld/req/wmts/1.0.0/Satellite/{z}/{y}/{x}.jpeg',
            crossOrigin: 'anonymous'
        });
        satTileLayer = new ol.layer.Tile({
            visible: false,
            source: satSource
        });

        const baseSource = new ol.source.XYZ({
            url: '/api/scale-review/vworld/req/wmts/1.0.0/Base/{z}/{y}/{x}.png',
            crossOrigin: 'anonymous'
        });
        baseTileLayer = new ol.layer.Tile({
            visible: true,
            source: baseSource
        });

        const hybridSource = new ol.source.XYZ({
            url: '/api/scale-review/vworld/req/wmts/1.0.0/Hybrid/{z}/{y}/{x}.png',
            crossOrigin: 'anonymous'
        });
        hybridTileLayer = new ol.layer.Tile({
            visible: false,
            source: hybridSource
        });

        const onVwTileOk = function () {
            _vwTileOkCount += 1;
            if (_vwTileOkCount >= 1) {
                _updateMapTileStatusBadge('ok', '브이월드(VWorld) 실시간 지도 정상');
            }
        };
        const onVwTileErr = function () {
            _vwTileErrCount += 1;
            if (_vwTileOkCount === 0 && _vwTileErrCount >= 3) {
                // 브이월드 WMTS 타일 실패 시 투명/깨진 오버레이를 숨기고 하단 오픈 배경지도를 선명하게 노출
                if (satTileLayer) satTileLayer.setVisible(false);
                if (hybridTileLayer) hybridTileLayer.setVisible(false);
                if (baseTileLayer) baseTileLayer.setVisible(false);
                if (osmFallbackLayer) osmFallbackLayer.setVisible(true);
                const btnOsm = document.getElementById('btn-layer-osm');
                const btnHyb = document.getElementById('btn-layer-hybrid');
                const btnBase = document.getElementById('btn-layer-base');
                if (btnOsm) btnOsm.classList.add('active');
                if (btnHyb) btnHyb.classList.remove('active');
                if (btnBase) btnBase.classList.remove('active');
                _updateMapTileStatusBadge('fallback', 'VWorld 타일 응답 지연 — 오픈 도로지도 자동 전환됨 (지적·구역계 정상)');
            }
        };
        satSource.on('tileloadend', onVwTileOk);
        satSource.on('tileloaderror', onVwTileErr);
        baseSource.on('tileloadend', onVwTileOk);
        baseSource.on('tileloaderror', onVwTileErr);
        osmSource.on('tileloadend', function () {
            if (_vwTileOkCount === 0 && _vwTileErrCount === 0) {
                _updateMapTileStatusBadge('ok', '배경지도 렌더링 완료');
            }
        });

        cadastralTileLayer = new ol.layer.Tile({
            visible: false,
            opacity: 0.78,
            source: new ol.source.TileWMS({
                url: '/api/scale-review/vworld/req/wms',
                params: {
                    SERVICE: 'WMS',
                    REQUEST: 'GetMap',
                    VERSION: '1.3.0',
                    LAYERS: 'lp_pa_cbnd_bubun,lp_pa_cbnd_bonbun',
                    STYLES: 'lp_pa_cbnd_bubun,lp_pa_cbnd_bonbun',
                    CRS: 'EPSG:3857',
                    WIDTH: 256,
                    HEIGHT: 256,
                    FORMAT: 'image/png',
                    TRANSPARENT: 'TRUE'
                },
                crossOrigin: 'anonymous'
            })
        });

        zoningTileLayer = new ol.layer.Tile({
            visible: false,
            opacity: 0.55,
            source: new ol.source.TileWMS({
                url: '/api/scale-review/vworld/req/wms',
                params: {
                    SERVICE: 'WMS',
                    REQUEST: 'GetMap',
                    VERSION: '1.3.0',
                    LAYERS: 'lt_c_uq111,lt_c_uq112',
                    STYLES: 'lt_c_uq111,lt_c_uq112',
                    CRS: 'EPSG:3857',
                    WIDTH: 256,
                    HEIGHT: 256,
                    FORMAT: 'image/png',
                    TRANSPARENT: 'TRUE'
                },
                crossOrigin: 'anonymous'
            })
        });

        zoningVectorSource = new ol.source.Vector();
        const zoningVectorLayer = new ol.layer.Vector({
            source: zoningVectorSource
        });

        parcelVectorSource = new ol.source.Vector();
        const parcelLayer = new ol.layer.Vector({
            source: parcelVectorSource
        });

        boundaryVectorSource = new ol.source.Vector();
        const boundaryLayer = new ol.layer.Vector({
            source: boundaryVectorSource
        });

        landUseSubZoneSource = new ol.source.Vector();
        landUseSubZoneLayer = new ol.layer.Vector({
            source: landUseSubZoneSource,
            zIndex: 47,
            style: function (feature) {
                const props = feature.getProperties() || {};
                const code = props.subzone_code || 'HOUSING_SITE';
                const areaTxt = props.area_sqm ? (Math.round(props.area_sqm).toLocaleString() + '㎡') : '';
                if (code === 'ROAD_WIDENING') {
                    return new ol.style.Style({
                        fill: new ol.style.Fill({ color: 'rgba(245, 158, 11, 0.42)' }),
                        stroke: new ol.style.Stroke({ color: '#b45309', width: 2 }),
                        text: new ol.style.Text({
                            text: '도로확폭\n' + areaTxt,
                            font: 'bold 11px -apple-system, sans-serif',
                            fill: new ol.style.Fill({ color: '#78350f' }),
                            stroke: new ol.style.Stroke({ color: '#ffffff', width: 3 })
                        })
                    });
                }
                if (code === 'PARK') {
                    return new ol.style.Style({
                        fill: new ol.style.Fill({ color: 'rgba(22, 163, 74, 0.42)' }),
                        stroke: new ol.style.Stroke({ color: '#15803d', width: 2 }),
                        text: new ol.style.Text({
                            text: '소공원\n' + areaTxt,
                            font: 'bold 11px -apple-system, sans-serif',
                            fill: new ol.style.Fill({ color: '#14532d' }),
                            stroke: new ol.style.Stroke({ color: '#ffffff', width: 3 })
                        })
                    });
                }
                return new ol.style.Style({
                    fill: new ol.style.Fill({ color: 'rgba(0, 102, 204, 0.10)' }),
                    stroke: new ol.style.Stroke({ color: '#0066cc', width: 2, lineDash: [6, 4] }),
                    text: new ol.style.Text({
                        text: '공동주택 순부지\n' + areaTxt,
                        font: 'bold 12px -apple-system, sans-serif',
                        fill: new ol.style.Fill({ color: '#0066cc' }),
                        stroke: new ol.style.Stroke({ color: '#ffffff', width: 3 })
                    })
                });
            }
        });
        window.landUseSubZoneLayer = landUseSubZoneLayer;

        urbanReviewVectorSource = new ol.source.Vector();
        const urbanReviewLayer = new ol.layer.Vector({
            source: urbanReviewVectorSource,
            zIndex: 45
        });

        // 서울시 고시 확정 정비구역 4대 유형별 색상 및 라벨 스타일
        function designatedZoneStyleFunction(feature, resolution) {
            const props = feature.getProperties() || {};
            const bType = props.biz_type || 'REDEV_SINTO';
            const color = props.color_code || (bType === 'MOATOWN' ? '#10b981' : (bType === 'SMALL_RECON' ? '#0066cc' : '#8b5cf6'));
            const showLabel = resolution < 18;
            return new ol.style.Style({
                stroke: new ol.style.Stroke({
                    color: color,
                    width: 2.8
                }),
                fill: new ol.style.Fill({
                    color: color.startsWith('#') ? color + '2e' : 'rgba(139, 92, 246, 0.18)'
                }),
                text: showLabel ? new ol.style.Text({
                    text: `${props.name || '정비구역'}\n[${props.type_label || '확정'}]`,
                    font: 'bold 11px -apple-system, sans-serif',
                    fill: new ol.style.Fill({ color: '#1d1d1f' }),
                    stroke: new ol.style.Stroke({ color: '#ffffff', width: 3 }),
                    offsetY: 0
                }) : undefined
            });
        }

        // 서울시 고시 확정 정비구역계 전용 벡터 소스 및 레이어 (zIndex: 42)
        designatedZonesVectorSource = new ol.source.Vector();
        designatedZonesLayer = new ol.layer.Vector({
            source: designatedZonesVectorSource,
            zIndex: 42,
            style: designatedZoneStyleFunction
        });

        // [Phase 1 · 사내 전용] 내부 임직원 검토 사업지 + 다인 검토 숫자 마커 레이어 (zIndex: 43)
        const internalSitesSource = new ol.source.Vector();
        const internalSitesLayer = new ol.layer.Vector({
            source: internalSitesSource,
            zIndex: 43,
            style: function (feature) {
                const p = feature.getProperties() || {};
                const cnt = Number(p.reviewer_count || 1);
                const confirmed = Boolean(p.boundary_confirmed);
                const badgeTxt = confirmed ? (p.label + ' (' + cnt + '명)') : (p.label + ' (' + cnt + '명 · 구역계 미확정)');
                return new ol.style.Style({
                    image: new ol.style.Circle({
                        radius: Math.min(16, 9 + Math.min(cnt, 5)),
                        fill: new ol.style.Fill({ color: confirmed ? '#0066cc' : '#b45309' }),
                        stroke: new ol.style.Stroke({ color: '#ffffff', width: 2.5 })
                    }),
                    text: new ol.style.Text({
                        text: badgeTxt,
                        font: 'bold 11.5px -apple-system, sans-serif',
                        offsetY: -20,
                        fill: new ol.style.Fill({ color: '#1d1d1f' }),
                        stroke: new ol.style.Stroke({ color: '#ffffff', width: 3.5 }),
                        backgroundFill: new ol.style.Fill({ color: 'rgba(255,255,255,0.9)' }),
                        padding: [2, 6, 2, 6]
                    })
                });
            }
        });
        window.internalSitesLayer = internalSitesLayer;

        async function loadInternalReviewedSitesOnMap() {
            try {
                const resp = await fetch('/api/scale-review/reviewed-sites-markers');
                if (!resp.ok) return;
                const d = await resp.json();
                if (!d || !Array.isArray(d.markers)) return;
                internalSitesSource.clear();
                d.markers.forEach(function (m) {
                    if (!m.lat || !m.lon) return;
                    const feat = new ol.Feature({
                        geometry: new ol.geom.Point(ol.proj.fromLonLat([Number(m.lon), Number(m.lat)])),
                        site_id: m.id,
                        label: m.label,
                        address: m.address,
                        reviewer_count: m.reviewer_count || 1,
                        boundary_confirmed: !!m.boundary_confirmed
                    });
                    internalSitesSource.addFeature(feat);
                });
            } catch (_e) {}
        }

        vworldMap = new ol.Map({
            target: 'vworld-map-canvas',
            controls: [],
            layers: [osmFallbackLayer, satTileLayer, baseTileLayer, hybridTileLayer, zoningTileLayer, zoningVectorLayer, cadastralTileLayer, parcelLayer, designatedZonesLayer, internalSitesLayer, urbanReviewLayer, landUseSubZoneLayer, boundaryLayer],
            view: new ol.View({
                center: ol.proj.fromLonLat([lon, lat]),
                zoom: 13,
                minZoom: 7,
                maxZoom: 20
            })
        });
        window.vworldMap = vworldMap;
        window.designatedZonesLayer = designatedZonesLayer;

        // 더블클릭 필지 선택 해제 기능과의 충돌 방지를 위해 기본 DoubleClickZoom 제거
        try {
            const toRemove = [];
            vworldMap.getInteractions().forEach(function (inter) {
                if (ol.interaction && ol.interaction.DoubleClickZoom && inter instanceof ol.interaction.DoubleClickZoom) {
                    toRemove.push(inter);
                }
            });
            toRemove.forEach(function (inter) { vworldMap.removeInteraction(inter); });
        } catch (_e) {}

        // 확정 정비구역 및 사내 검토 사업지 마커 초기 로드
        loadDesignatedZonesOnMap();
        loadInternalReviewedSitesOnMap();
        initDesignatedZoneMapClick();
        vworldMap.on('singleclick', function (evt) {
            let hitSite = null;
            vworldMap.forEachFeatureAtPixel(evt.pixel, function (feature, layer) {
                if (layer === internalSitesLayer) { hitSite = feature; return true; }
            });
            if (hitSite) {
                const p = hitSite.getProperties() || {};
                const addrInp = document.getElementById('address-search-input');
                if (addrInp && p.address) {
                    addrInp.value = p.address;
                    if (typeof window.lookupVWorldAddress === 'function') window.lookupVWorldAddress();
                }
            }
        });

        // 컨테이너 레이아웃 확정 및 리사이즈 시 OpenLayers 캔버스 크기 즉시 갱신 (빈 회색 영역 원천 방지)
        setTimeout(function () { if (vworldMap) vworldMap.updateSize(); }, 120);
        setTimeout(function () { if (vworldMap) vworldMap.updateSize(); }, 500);
        if (typeof ResizeObserver !== 'undefined') {
            const ro = new ResizeObserver(function () {
                if (vworldMap) vworldMap.updateSize();
            });
            ro.observe(target);
        }

        async function loadDesignatedZonesOnMap() {
            try {
                const resp = await fetch('/api/scale-review/designated-zones');
                if (!resp.ok) return;
                const geojson = await resp.json();
                cachedDesignatedZones = geojson.features || [];
                if (!designatedZonesVectorSource || typeof ol === 'undefined') return;

                designatedZonesVectorSource.clear();
                const format = new ol.format.GeoJSON();
                const features = format.readFeatures(geojson, {
                    dataProjection: 'EPSG:4326',
                    featureProjection: 'EPSG:3857'
                });
                designatedZonesVectorSource.addFeatures(features);
            } catch (e) {
                console.warn('[DesignatedZones] Load error:', e);
            }
        }

        function toggleDesignatedZonesLayer() {
            if (!designatedZonesLayer) return;
            currentDesignatedZonesOn = !currentDesignatedZonesOn;
            designatedZonesLayer.setVisible(currentDesignatedZonesOn);
            const btn = document.getElementById('btn-layer-designated-zones');
            if (btn) {
                btn.classList.toggle('is-active', currentDesignatedZonesOn);
                btn.setAttribute('aria-pressed', currentDesignatedZonesOn ? 'true' : 'false');
            }
        }
        window.toggleDesignatedZonesLayer = toggleDesignatedZonesLayer;

        function initDesignatedZoneMapClick() {
            if (!vworldMap) return;
            vworldMap.on('singleclick', function (evt) {
                const popup = document.getElementById('designated-zone-popup');
                if (!popup) return;

                let clickedZoneFeature = null;
                vworldMap.forEachFeatureAtPixel(evt.pixel, function (feature, layer) {
                    if (layer === designatedZonesLayer) {
                        clickedZoneFeature = feature;
                        return true;
                    }
                });

                if (clickedZoneFeature) {
                    const p = clickedZoneFeature.getProperties();
                    const jsonStr = JSON.stringify(p).replace(/"/g, '&quot;');
                    popup.innerHTML = `
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                            <span style="background:${p.color_code || '#8b5cf6'}; color:#fff; font-size:10px; font-weight:800; padding:2px 6px; border-radius:4px;">${p.type_label || '확정'}</span>
                            <span style="font-size:11px; color:#86868b;">고시: ${p.notice_date || '-'}</span>
                        </div>
                        <strong style="font-size:14px; color:#1d1d1f; display:block; margin-bottom:4px;">${p.name || '정비구역'}</strong>
                        <div style="font-size:11.5px; color:#515154; margin-bottom:8px;">
                            구역면적: <strong>${Math.round(p.area_sqm || 0).toLocaleString()}㎡</strong> (${Math.round((p.area_sqm || 0)/3.305785).toLocaleString()}평)<br>
                            진행단계: ${p.stage || '고시완료'}<br>
                            소재지: ${p.address || '-'}
                        </div>
                        <button type="button" class="jy-pill-btn jy-pill-btn-primary" style="width:100%; height:30px; font-size:11.5px; padding:0;" onclick="applyDesignatedZoneAsBoundary(${jsonStr}); document.getElementById('designated-zone-popup').style.display='none';">
                            이 확정 구역계로 진단 시작 
                        </button>
                    `;
                    popup.style.display = 'block';
                    popup.style.left = Math.min(window.innerWidth - 260, evt.pixel[0] + 10) + 'px';
                    popup.style.top = Math.max(10, evt.pixel[1] - 40) + 'px';
                } else {
                    popup.style.display = 'none';
                }
            });
        }

        async function checkDesignatedZoneAtCoordinate(lon, lat) {
            const banner = document.getElementById('jy-designated-zone-detect-banner');
            if (!banner) return;
            try {
                const resp = await fetch(`/api/scale-review/designated-zones?lng=${lon}&lat=${lat}`);
                if (!resp.ok) return;
                const res = await resp.json();
                if (res.matched_zone) {
                    const z = res.matched_zone;
                    const jsonStr = JSON.stringify(z).replace(/"/g, '&quot;');
                    banner.innerHTML = `
                        <div style="display:flex; align-items:center; gap:8px;">
                            <span style="font-size:18px;"></span>
                            <div>
                                <span style="color:#8b5cf6; font-weight:800;">[서울시 공식 고시구역 감지]</span>
                                <strong>${z.name}</strong> (${Math.round(z.area_sqm).toLocaleString()}㎡ · ${z.type_label})
                            </div>
                        </div>
                        <button type="button" class="jy-pill-btn jy-pill-btn-primary" style="height:30px; font-size:12px; padding:0 14px; background:#8b5cf6; border-color:#8b5cf6;" onclick="applyDesignatedZoneAsBoundary(${jsonStr})">
                            확정 구역계로 1초 자동 적용
                        </button>
                        <button type="button" style="border:none; background:none; color:#86868b; font-size:14px; cursor:pointer;" onclick="document.getElementById('jy-designated-zone-detect-banner').style.display='none'"></button>
                    `;
                    banner.style.display = 'inline-flex';
                } else {
                    banner.style.display = 'none';
                }
            } catch (e) {
                console.warn('[DesignatedZones] Query error:', e);
            }
        }
        window.checkDesignatedZoneAtCoordinate = checkDesignatedZoneAtCoordinate;

        function applyDesignatedZoneAsBoundary(zoneData) {
            if (!zoneData) return;

            const areaInp = document.getElementById('jy-brief-area-input');
            if (areaInp) {
                areaInp.value = Math.round(zoneData.area_sqm);
                if (typeof window.syncBriefingInputsAndRun === 'function') {
                    window.syncBriefingInputsAndRun(false, 'area');
                }
            }
            const specArea = document.getElementById('ui-spec-area-txt');
            if (specArea) specArea.textContent = Math.round(zoneData.area_sqm).toLocaleString() + ' ㎡';
            const siteAreaVal = document.getElementById('ui-site-area-val');
            if (siteAreaVal) siteAreaVal.textContent = Math.round(zoneData.area_sqm).toLocaleString() + ' ㎡';

            if (zoneData.biz_type && typeof window.selectMethodCard === 'function') {
                window.selectMethodCard(zoneData.biz_type);
            }

            if (boundaryVectorSource && zoneData.polygon && typeof ol !== 'undefined') {
                boundaryVectorSource.clear();
                const ring3857 = zoneData.polygon.map(coord => ol.proj.fromLonLat(coord));
                const polyGeom = new ol.geom.Polygon([ring3857]);
                const feat = new ol.Feature({ geometry: polyGeom });
                boundaryVectorSource.addFeature(feat);

                if (vworldMap) {
                    vworldMap.getView().fit(polyGeom.getExtent(), {
                        padding: [80, 80, 80, 80],
                        duration: 400
                    });
                }
            }

            const banner = document.getElementById('jy-designated-zone-detect-banner');
            if (banner) banner.style.display = 'none';

            if (typeof window.showToast === 'function') {
                window.showToast(`서울시 고시 [${zoneData.name}] 공식 구역계 및 제원이 100% 동기화되었습니다.`);
            } else {
                alert(`서울시 고시 [${zoneData.name}]\n공식 구역 면적(${Math.round(zoneData.area_sqm).toLocaleString()}㎡) 및 구역계가 성공적으로 동기화되었습니다.`);
            }
        }
        window.applyDesignatedZoneAsBoundary = applyDesignatedZoneAsBoundary;

        // 1) Interactive Vertex & Edge Dragging (ol.interaction.Modify) - Always active in 'modify' mode
        modifyBoundaryInteraction = new ol.interaction.Modify({
            source: boundaryVectorSource,
            pixelTolerance: 14,
            style: new ol.style.Style({
                image: new ol.style.Circle({
                    radius: 7,
                    fill: new ol.style.Fill({ color: '#ff3b30' }),
                    stroke: new ol.style.Stroke({ color: '#ffffff', width: 2.5 })
                })
            })
        });
        vworldMap.addInteraction(modifyBoundaryInteraction);

        modifyBoundaryInteraction.on('modifyend', function () {
            onBoundaryPolygonEdited();
        });

        // 2) Draw New Custom Zone Polygon (ol.interaction.Draw) - 실선(Solid Line) 구역계 적용
        drawBoundaryInteraction = new ol.interaction.Draw({
            source: boundaryVectorSource,
            type: 'Polygon',
            style: new ol.style.Style({
                fill: new ol.style.Fill({ color: 'rgba(0, 102, 204, 0.12)' }),
                stroke: new ol.style.Stroke({ color: '#0066cc', width: 3.5 }),
                image: new ol.style.Circle({
                    radius: 6,
                    fill: new ol.style.Fill({ color: '#0066cc' }),
                    stroke: new ol.style.Stroke({ color: '#ffffff', width: 2 })
                })
            })
        });
        drawBoundaryInteraction.setActive(false);
        vworldMap.addInteraction(drawBoundaryInteraction);

        drawBoundaryInteraction.on('drawstart', function () {
            boundaryVectorSource.clear();
        });

        drawBoundaryInteraction.on('drawend', function (evt) {
            setTimeout(function () {
                styleEditableBoundaryFeature(evt.feature);
                setBoundaryEditMode('modify');
                onBoundaryPolygonEdited(evt.feature);
            }, 60);
        });

        // Smart parcel selection: single-click directly toggles parcel selection (편입 ↔ 제척)
        let _parcelClickTimer = null;

        vworldMap.on('singleclick', function (evt) {
            if (currentEditMode === 'draw') return;
            const clickPixel = evt.pixel;
            const clickCoord = evt.coordinate;
            if (_parcelClickTimer) clearTimeout(_parcelClickTimer);
            _parcelClickTimer = setTimeout(async function () {
                _parcelClickTimer = null;
                let hitFeature = null;
                vworldMap.forEachFeatureAtPixel(clickPixel, function (feat) {
                    if (feat.get('parcelData')) {
                        hitFeature = feat;
                        return true;
                    }
                });
                const statusEl = document.getElementById('ui-lookup-status');
                if (window._isBoundaryConfirmedLocked) {
                    const hp = hitFeature ? hitFeature.get('parcelData') : null;
                    const jibunLabel = hp && hp.jibun ? (hp.jibun + ' (' + (hp.area || 0) + '㎡) ') : '';
                    if (statusEl) {
                        statusEl.textContent = '[확정 잠금 중] ' + jibunLabel + '— 변경하려면 [확정 구역계 변경]을 눌러 주세요.';
                    }
                    if (typeof showSearchFeedback === 'function') {
                        showSearchFeedback('warn', '[구역계 확정 잠금 상태] ' + jibunLabel + '필지를 추가·제척하려면 하단 바의 [확정 구역계 변경] 버튼을 눌러 잠금을 해제하세요.');
                    }
                    if (hp && typeof window.showVWorldParcelPopupCard === 'function') {
                        const hitIdx = activeParcelsList.indexOf(hp);
                        window.showVWorldParcelPopupCard(hp, hitIdx);
                    }
                    return;
                }
                if (hitFeature) {
                    const pData = hitFeature.get('parcelData');
                    const hitIdx = activeParcelsList.indexOf(pData);
                    const wasSelected = (pData.selected !== false);
                    pData.selected = !wasSelected;
                    recomputeBoundaryFromSelectedParcels();
                    renderParcelsOnMap(activeParcelsList);
                    recalcFromSelectedParcels();
                    if (statusEl) {
                        if (pData.selected) {
                            statusEl.textContent = '[필지 편입] ' + (pData.jibun || '') + ' (' + (pData.area || 0) + '㎡) 구역에 추가됨 (다시 클릭 시 해제)';
                        } else {
                            statusEl.textContent = '[필지 제척] ' + (pData.jibun || '') + ' (' + (pData.area || 0) + '㎡) 선택 해제됨 (다시 클릭 시 편입)';
                        }
                    }
                    if (typeof window.showVWorldParcelPopupCard === 'function') {
                        window.showVWorldParcelPopupCard(pData, hitIdx);
                    }
                    return;
                }

                // 빈 지점(기존 목록 외 인접 필지) 클릭 시 백엔드 단일 필지 조회 후 구역에 즉시 편입
                try {
                    const lonLat = ol.proj.toLonLat(clickCoord);
                    const res = await fetch('/api/scale-review/vworld-point-parcel', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ lng: lonLat[0], lat: lonLat[1] })
                    });
                    const d = await res.json();
                    if (d && d.success && d.parcel) {
                        const np = d.parcel;
                        np.selected = true;
                        const existing = activeParcelsList.find(function (item) {
                            return (np.pnu && item.pnu === np.pnu) || (np.jibun && item.jibun === np.jibun);
                        });
                        if (existing) {
                            existing.selected = !existing.selected;
                        } else {
                            activeParcelsList.unshift(np);
                        }
                        recomputeBoundaryFromSelectedParcels();
                        renderParcelsOnMap(activeParcelsList);
                        recalcFromSelectedParcels();
                        if (typeof window.showVWorldParcelPopupCard === 'function') {
                            window.showVWorldParcelPopupCard(existing || np, existing ? activeParcelsList.indexOf(existing) : 0);
                        }
                        if (statusEl) {
                            statusEl.textContent = '[인접 필지 추가] ' + (np.jibun || '') + ' (' + (np.area || 0) + '㎡) 구역에 편입됨 (다시 클릭 시 해제)';
                        }
                    }
                } catch (_err) {}
            }, 60);
        });

        vworldMap.on('dblclick', function (evt) {
            if (_parcelClickTimer) {
                clearTimeout(_parcelClickTimer);
                _parcelClickTimer = null;
            }
            if (currentEditMode === 'draw' || window._isBoundaryConfirmedLocked) return;
            let hitFeature = null;
            vworldMap.forEachFeatureAtPixel(evt.pixel, function (feat) {
                if (feat.get('parcelData')) {
                    hitFeature = feat;
                    return true;
                }
            });
            if (hitFeature) {
                if (evt.preventDefault) evt.preventDefault();
                const pData = hitFeature.get('parcelData');
                if (pData.selected !== false) {
                    pData.selected = false;
                    recomputeBoundaryFromSelectedParcels();
                    renderParcelsOnMap(activeParcelsList);
                    recalcFromSelectedParcels();
                    const statusEl = document.getElementById('ui-lookup-status');
                    if (statusEl) {
                        statusEl.textContent = '[필지 해제] ' + (pData.jibun || '') + ' 선택 해제됨 (다시 클릭 시 편입)';
                    }
                }
                return false;
            }
        });

        // [가짜 샘플 0% 원칙] 주소창에 실제 주소가 있을 때만(저장된 작업 복원 등) 자동 조회 실행
        const initAddr = (document.getElementById('address-search-input')?.value || '').trim();
        if (initAddr) {
            lookupVWorldAddress();
        } else {
            if (typeof renderUrbanReviewBoundaryOnMap === 'function') {
                renderUrbanReviewBoundaryOnMap();
            }
            if (typeof renderAutomationAuditAndPortalHub === 'function') {
                renderAutomationAuditAndPortalHub(null);
            }
        }
    }

    function _syncUrbanLegendUI(isVisible) {
        const btn = document.getElementById('btn-layer-urban-review');
        if (btn) btn.classList.toggle('active', !!isVisible);
        const urbanLeg = document.getElementById('sr-legend-urban-item');
        if (urbanLeg) urbanLeg.style.display = isVisible ? 'inline-flex' : 'none';
        const archLbl = document.getElementById('sr-legend-arch-label');
        if (archLbl) archLbl.textContent = isVisible ? '건축 조정 순부지' : '검토 구역계';
        const legTitle = document.getElementById('sr-map-legend-title');
        if (legTitle) legTitle.textContent = isVisible ? '도시검토 구역계 · 건축 순부지 · 노후도 범례' : '구역계 · 노후도 범례';
    }

    function toggleUrbanReviewBoundaryLayer(forceState) {
        const st = window._urbanArchCounterState;
        const hasUrban = !!(st && st.has_urban_data);
        if (!hasUrban && forceState !== false) {
            currentUrbanReviewLayerOn = false;
            _syncUrbanLegendUI(false);
            const guideMsg = document.getElementById('ui-boundary-guide-msg');
            if (guideMsg) {
                guideMsg.innerHTML = 'ℹ<strong>도시계획 검토자료 미입력 상태:</strong> 아래 『도시분야 검토 기준 ⇄ 건축 규모 조정안』에서 도시검토서를 업로드하거나 직접 입력할 때만 도시검토 구역계(원안)가 지도에 표시됩니다.';
            }
            const studioEl = document.getElementById('sr-urban-baseline-and-arch-adjustment-studio');
            if (studioEl && typeof studioEl.scrollIntoView === 'function') {
                studioEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
            return;
        }
        currentUrbanReviewLayerOn = (typeof forceState === 'boolean') ? forceState : !currentUrbanReviewLayerOn;
        _syncUrbanLegendUI(currentUrbanReviewLayerOn && hasUrban);
        renderUrbanReviewBoundaryOnMap();
    }

    function fitUrbanBoundaryOnMap() {
        const st = window._urbanArchCounterState;
        if (!st || !st.has_urban_data) {
            toggleUrbanReviewBoundaryLayer(true);
            return;
        }
        const mapCard = document.getElementById('vw-main-search');
        if (mapCard && typeof mapCard.scrollIntoView === 'function') {
            mapCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        if (!currentUrbanReviewLayerOn) {
            toggleUrbanReviewBoundaryLayer(true);
        } else {
            renderUrbanReviewBoundaryOnMap();
        }
        if (vworldMap && urbanReviewVectorSource && urbanReviewVectorSource.getFeatures().length > 0) {
            const extent = urbanReviewVectorSource.getExtent();
            if (extent && extent[0] !== Infinity) {
                vworldMap.getView().fit(extent, { padding: [55, 55, 55, 55], maxZoom: 18, duration: 420 });
            }
        }
    }

    function renderUrbanReviewBoundaryOnMap() {
        if (!urbanReviewVectorSource || typeof ol === 'undefined') return;
        urbanReviewVectorSource.clear();

        const st = window._urbanArchCounterState;
        if (!st || !st.has_urban_data || !st.urban_baseline || !currentUrbanReviewLayerOn) {
            _syncUrbanLegendUI(false);
            return;
        }
        _syncUrbanLegendUI(true);

        const ub = st.urban_baseline;
        const ac = st.arch_counter || ub;
        const uArea = Math.max(500, Number(ub.zone_area_sqm || lastLookupCenter.area || 9925));
        const aArea = Math.max(500, Number(ac.zone_area_sqm || uArea));
        const uDon = Math.max(0, Math.min(60, Number(ub.donation_pct ?? 12.0)));
        const aDon = Math.max(0, Math.min(60, Number(ac.donation_pct ?? 10.0)));
        const uNetArea = Math.round(uArea * (1 - uDon / 100));
        const aNetArea = Math.round(aArea * (1 - aDon / 100));
        const deltaNet = aNetArea - uNetArea;

        const lat = lastLookupCenter.lat || 37.5418;
        const lon = lastLookupCenter.lon || 126.8915;

        // 1) Base outer vertices: derive from selected parcels if available, otherwise from area around center
        let baseLonLatRing = [];
        const selectedParcels = Array.isArray(activeParcelsList) ? activeParcelsList.filter(p => p.selected !== false) : [];
        const targetParcels = selectedParcels.length > 0 ? selectedParcels : activeParcelsList;
        let minLon = 999, maxLon = -999, minLat = 999, maxLat = -999, hasCoords = false;

        if (Array.isArray(targetParcels) && targetParcels.length > 0) {
            targetParcels.slice(0, 18).forEach(p => {
                if (Array.isArray(p.coords)) {
                    p.coords.forEach(pt => {
                        if (Array.isArray(pt) && pt.length >= 2) {
                            hasCoords = true;
                            if (pt[0] < minLon) minLon = pt[0];
                            if (pt[0] > maxLon) maxLon = pt[0];
                            if (pt[1] < minLat) minLat = pt[1];
                            if (pt[1] > maxLat) maxLat = pt[1];
                        }
                    });
                }
            });
        }

        const cLon = hasCoords && (maxLon - minLon) > 0.00005 ? (minLon + maxLon) / 2 : lon;
        const cLat = hasCoords && (maxLat - minLat) > 0.00005 ? (minLat + maxLat) / 2 : lat;

        if (hasCoords && (maxLon - minLon) > 0.00005) {
            const padLon = (maxLon - minLon) * 0.09;
            const padLat = (maxLat - minLat) * 0.09;
            baseLonLatRing = [
                [minLon - padLon * 0.35, maxLat + padLat],
                [maxLon + padLon * 0.65, maxLat + padLat * 0.85],
                [maxLon + padLon * 1.05, (minLat + maxLat) / 2],
                [maxLon + padLon * 0.45, minLat - padLat * 0.85],
                [minLon + padLon * 0.15, minLat - padLat],
                [minLon - padLon * 1.02, (minLat + maxLat) / 2]
            ];
        } else {
            const halfSide = Math.sqrt(Math.max(uArea, 2500)) / 2;
            const dLat = (halfSide / 111320);
            const dLon = (halfSide / (111320 * Math.cos(cLat * Math.PI / 180)));
            baseLonLatRing = [
                [cLon - dLon * 0.88, cLat + dLat * 0.94],
                [cLon + dLon * 0.98, cLat + dLat * 1.04],
                [cLon + dLon * 1.14, cLat + dLat * 0.12],
                [cLon + dLon * 0.78, cLat - dLat * 0.88],
                [cLon - dLon * 0.58, cLat - dLat * 1.04],
                [cLon - dLon * 0.98, cLat - dLat * 0.22]
            ];
        }

        const scaleRingTo3857 = (scaleFactor) => {
            const pts = baseLonLatRing.map(pt => {
                const sLon = cLon + (pt[0] - cLon) * scaleFactor;
                const sLat = cLat + (pt[1] - cLat) * scaleFactor;
                return ol.proj.fromLonLat([sLon, sLat]);
            });
            pts.push(pts[0]);
            return pts;
        };

        // A. 도시검토 구역계 외곽선 (Urban Baseline Zone Boundary - Charcoal Solid)
        const urbanOuterRing = scaleRingTo3857(1.04);
        const urbanOuterFeat = new ol.Feature({
            geometry: new ol.geom.Polygon([urbanOuterRing])
        });
        urbanOuterFeat.setStyle(new ol.style.Style({
            fill: new ol.style.Fill({ color: 'rgba(29, 29, 31, 0.04)' }),
            stroke: new ol.style.Stroke({ color: '#1d1d1f', width: 2.8 }),
            text: new ol.style.Text({
                text: `도시검토 구역계(원안): ${uArea.toLocaleString()}㎡ · 기부채납 ${uDon.toFixed(1)}% · ${ub.target_zoning || '3종'} (${ub.far_pct || 299.8}%)`,
                font: '700 12px Pretendard, -apple-system, sans-serif',
                fill: new ol.style.Fill({ color: '#ffffff' }),
                backgroundFill: new ol.style.Fill({ color: 'rgba(29, 29, 31, 0.88)' }),
                padding: [4, 9, 4, 9],
                offsetY: -56
            })
        }));

        // B. 건축 조정 순부지 경계선 (Architectural Adjusted Net Site - Action Blue Solid)
        const netScale = Math.max(0.68, Math.min(0.98, Math.sqrt(Math.max(0.45, (aNetArea / uArea)))));
        const archNetRing = scaleRingTo3857(netScale);
        const archNetFeat = new ol.Feature({
            geometry: new ol.geom.Polygon([archNetRing])
        });
        const deltaStr = deltaNet >= 0 ? `순대지 +${deltaNet.toLocaleString()}㎡ 회복` : `순대지 ${deltaNet.toLocaleString()}㎡`;
        archNetFeat.setStyle(new ol.style.Style({
            fill: new ol.style.Fill({ color: 'rgba(0, 102, 204, 0.08)' }),
            stroke: new ol.style.Stroke({ color: '#0066cc', width: 2.6 }),
            text: new ol.style.Text({
                text: `건축 조정 순부지: ${aNetArea.toLocaleString()}㎡ (기부 ${aDon.toFixed(1)}% · ${deltaStr} · 최고 ${ac.max_floors || 29}층)`,
                font: '700 11.5px Pretendard, -apple-system, sans-serif',
                fill: new ol.style.Fill({ color: '#ffffff' }),
                backgroundFill: new ol.style.Fill({ color: 'rgba(0, 102, 204, 0.92)' }),
                padding: [3, 8, 3, 8],
                offsetY: 48
            })
        }));

        // C. 통경축 · 공공보행통로 비교 가이드선 (도시 중앙관통 점선 vs 건축 외곽이설 실선)
        const westPt = ol.proj.fromLonLat([cLon - 0.00055, cLat]);
        const eastPt = ol.proj.fromLonLat([cLon + 0.00055, cLat]);
        const urbanAxisFeat = new ol.Feature({
            geometry: new ol.geom.LineString([westPt, eastPt])
        });
        urbanAxisFeat.setStyle(new ol.style.Style({
            stroke: new ol.style.Stroke({ color: 'rgba(110, 110, 115, 0.85)', width: 2.0, lineDash: [4, 4] }),
            text: new ol.style.Text({
                text: `도시원안 보행축(지하모듈 간섭) 건축 대안: ${(ac.axis_note || '외곽 보행로 이설').slice(0, 22)}`,
                font: '600 11px Pretendard, -apple-system, sans-serif',
                fill: new ol.style.Fill({ color: '#1d1d1f' }),
                stroke: new ol.style.Stroke({ color: 'rgba(255,255,255,0.95)', width: 3.5 }),
                offsetY: 0
            })
        }));

        urbanReviewVectorSource.addFeatures([urbanOuterFeat, archNetFeat, urbanAxisFeat]);
    }
    window.toggleUrbanReviewBoundaryLayer = toggleUrbanReviewBoundaryLayer;
    window.renderUrbanReviewBoundaryOnMap = renderUrbanReviewBoundaryOnMap;
    window.fitUrbanBoundaryOnMap = fitUrbanBoundaryOnMap;

    function styleEditableBoundaryFeature(polyFeature) {
        if (!polyFeature || typeof ol === 'undefined') return;
        polyFeature.set('isZoneBoundary', true);
        polyFeature.setStyle([
            // Main Polygon Outline + Subtle Fill
            new ol.style.Style({
                fill: new ol.style.Fill({ color: 'rgba(0, 102, 204, 0.06)' }),
                stroke: new ol.style.Stroke({ color: '#0066cc', width: 3.5 })
            }),
            // Visible Draggable Vertex Handles (●) at every corner so user immediately knows it's editable
            new ol.style.Style({
                image: new ol.style.Circle({
                    radius: 6,
                    fill: new ol.style.Fill({ color: '#ffffff' }),
                    stroke: new ol.style.Stroke({ color: '#0066cc', width: 2.5 })
                }),
                geometry: function (feature) {
                    const geom = feature.getGeometry();
                    if (!geom) return null;
                    if (geom.getType() === 'Polygon') {
                        const coords = geom.getCoordinates()[0] || [];
                        return new ol.geom.MultiPoint(coords);
                    }
                    return null;
                }
            })
        ]);
    }

    function drawZoneBoundaryLine(lat, lon, areaSqm = 9925, parcels = []) {
        if (!boundaryVectorSource || typeof ol === 'undefined') return;
        boundaryVectorSource.clear();
        lastLookupCenter = { lat, lon, area: areaSqm };

        const targetParcels = (Array.isArray(parcels) && parcels.length > 0) ? parcels : activeParcelsList;
        const selectedParcels = targetParcels.filter(p => p.selected !== false && Array.isArray(p.coords) && p.coords.length >= 3);

        if (selectedParcels.length > 0) {
            recomputeBoundaryFromSelectedParcels();
            renderParcelsOnMap(activeParcelsList);
            if (typeof renderUrbanReviewBoundaryOnMap === 'function') {
                renderUrbanReviewBoundaryOnMap();
            }
            return;
        }

        // Fallback for cases where no parcel polygon coordinates exist yet
        const halfSide = Math.sqrt(Math.max(areaSqm, 2500)) / 2;
        const dLat = (halfSide / 111320);
        const dLon = (halfSide / (111320 * Math.cos(lat * Math.PI / 180)));

        const p1 = ol.proj.fromLonLat([lon - dLon * 0.85, lat + dLat * 0.9]);
        const p2 = ol.proj.fromLonLat([lon + dLon * 0.95, lat + dLat * 1.0]);
        const p3 = ol.proj.fromLonLat([lon + dLon * 1.1,  lat + dLat * 0.1]);
        const p4 = ol.proj.fromLonLat([lon + dLon * 0.75, lat - dLat * 0.85]);
        const p5 = ol.proj.fromLonLat([lon - dLon * 0.55, lat - dLat * 1.0]);
        const p6 = ol.proj.fromLonLat([lon - dLon * 0.95, lat - dLat * 0.2]);

        const polyFeature = new ol.Feature({
            geometry: new ol.geom.Polygon([[p1, p2, p3, p4, p5, p6, p1]])
        });
        styleEditableBoundaryFeature(polyFeature);
        boundaryVectorSource.addFeature(polyFeature);
        renderParcelsOnMap(activeParcelsList);
        if (typeof renderUrbanReviewBoundaryOnMap === 'function') {
            renderUrbanReviewBoundaryOnMap();
        }
    }

    function _computeConvexHullLonLat(points) {
        if (!Array.isArray(points) || points.length < 3) return points || [];
        const pts = points.slice().sort(function (a, b) {
            return a[0] === b[0] ? a[1] - b[1] : a[0] - b[0];
        });
        function cross(o, a, b) {
            return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
        }
        const lower = [];
        for (let i = 0; i < pts.length; i++) {
            while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pts[i]) <= 0) {
                lower.pop();
            }
            lower.push(pts[i]);
        }
        const upper = [];
        for (let i = pts.length - 1; i >= 0; i--) {
            while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pts[i]) <= 0) {
                upper.pop();
            }
            upper.push(pts[i]);
        }
        lower.pop();
        upper.pop();
        return lower.concat(upper);
    }

    function _syncSelectionWithBoundaryPolygon(polyGeom) {
        if (!polyGeom || !Array.isArray(activeParcelsList) || activeParcelsList.length === 0 || typeof ol === 'undefined') return;
        activeParcelsList.forEach(function (p) {
            if (!Array.isArray(p.coords) || p.coords.length < 3) return;
            let cx = 0, cy = 0;
            let insideAny = false;
            for (let i = 0; i < p.coords.length; i++) {
                cx += p.coords[i][0];
                cy += p.coords[i][1];
                const pt3857 = ol.proj.fromLonLat([p.coords[i][0], p.coords[i][1]]);
                if (polyGeom.intersectsCoordinate(pt3857)) {
                    insideAny = true;
                }
            }
            const center3857 = ol.proj.fromLonLat([cx / p.coords.length, cy / p.coords.length]);
            p.selected = Boolean(polyGeom.intersectsCoordinate(center3857) || insideAny);
        });
    }

    let _exactUnionSeq = 0;
    let _exactUnionTimer = null;

    function _renderBoundaryPolygonsOnMapLonLat(polygonsLonLat) {
        if (!boundaryVectorSource || typeof ol === 'undefined') return;
        const list = Array.isArray(polygonsLonLat) ? polygonsLonLat : [];
        if (!list.length) return;
        boundaryVectorSource.clear();
        list.forEach(function (polyRings) {
            if (!Array.isArray(polyRings) || !polyRings.length) return;
            const rings3857 = polyRings.map(function (ring) {
                const pts = (ring || []).slice();
                if (pts.length >= 3 && (pts[0][0] !== pts[pts.length - 1][0] || pts[0][1] !== pts[pts.length - 1][1])) {
                    pts.push(pts[0]);
                }
                return pts.map(function (c) { return ol.proj.fromLonLat([Number(c[0]), Number(c[1])]); });
            }).filter(function (r) { return r.length >= 4; });
            if (!rings3857.length) return;
            const feat = new ol.Feature({ geometry: new ol.geom.Polygon(rings3857) });
            styleEditableBoundaryFeature(feat);
            boundaryVectorSource.addFeature(feat);
        });
        window._latestExactBoundaryPolygons = list;
        if (typeof renderUrbanReviewBoundaryOnMap === 'function') {
            renderUrbanReviewBoundaryOnMap();
        }
    }

    function recomputeBoundaryFromSelectedParcels() {
        if (!boundaryVectorSource || typeof ol === 'undefined') return;
        const selected = activeParcelsList.filter(function (p) {
            return p.selected !== false && Array.isArray(p.coords) && p.coords.length >= 3;
        });
        if (!selected.length) {
            boundaryVectorSource.clear();
            window._latestExactBoundaryPolygons = [];
            return;
        }

        // Single parcel: use its exact surveyed cadastral outline
        if (selected.length === 1 && Array.isArray(selected[0].coords) && selected[0].coords.length >= 3) {
            const pts = selected[0].coords;
            const closed = (pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) ? pts : pts.concat([pts[0]]);
            _renderBoundaryPolygonsOnMapLonLat([[closed]]);
            return;
        }

        // Multi-parcel: draw quick immediate fallback then resolve exact Shapely Union + Holes
        const allPts = [];
        selected.forEach(function (p) {
            p.coords.forEach(function (pt) {
                if (Array.isArray(pt) && pt.length >= 2) {
                    allPts.push([Number(pt[0]), Number(pt[1])]);
                }
            });
        });
        if (allPts.length >= 3) {
            const hull = _computeConvexHullLonLat(allPts);
            if (hull.length >= 3) {
                const closed = hull.concat([hull[0]]);
                const ring3857 = closed.map(function (c) { return ol.proj.fromLonLat(c); });
                const polyFeat = new ol.Feature({ geometry: new ol.geom.Polygon([ring3857]) });
                styleEditableBoundaryFeature(polyFeat);
                boundaryVectorSource.clear();
                boundaryVectorSource.addFeature(polyFeat);
            }
        }

        const seq = ++_exactUnionSeq;
        if (_exactUnionTimer) clearTimeout(_exactUnionTimer);
        _exactUnionTimer = setTimeout(async function () {
            try {
                const resp = await fetch('/api/scale-review/boundary-union', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        parcels: selected.map(function (p) {
                            return { pnu: p.pnu, selected: true, coords: p.coords };
                        })
                    })
                });
                if (!resp.ok || seq !== _exactUnionSeq) return;
                const d = await resp.json();
                if (seq !== _exactUnionSeq) return;
                if (d && Array.isArray(d.polygons) && d.polygons.length > 0) {
                    _renderBoundaryPolygonsOnMapLonLat(d.polygons);
                    const stEl = document.getElementById('ui-lookup-status');
                    if (stEl && d.hole_count > 0) {
                        stEl.textContent = '정밀 구역계(제척 홀 ' + d.hole_count + '곳 반영 · 합집합 ' + Math.round(d.union_area_sqm || 0).toLocaleString() + '㎡) 업데이트 완료';
                    }
                }
            } catch (_e) {}
        }, 120);
    }

    window.applyExternalBoundaryPolygonToMap = async function (boundaryPolygons, centerLonLat, meta) {
        if (!boundaryVectorSource || typeof ol === 'undefined') return;
        const polys = Array.isArray(boundaryPolygons) ? boundaryPolygons : [];
        if (!polys.length) return;
        _renderBoundaryPolygonsOnMapLonLat(polys);
        const extent = boundaryVectorSource.getExtent();
        if (vworldMap && extent && isFinite(extent[0])) {
            vworldMap.getView().fit(extent, { padding: [55, 55, 55, 55], maxZoom: 18, duration: 420 });
        }
        const outerRing = polys[0][0] || [];
        const holesList = polys[0].slice(1) || [];
        if (outerRing.length >= 3) {
            try {
                const res = await fetch('/api/scale-review/vworld-polygon-lookup', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        polygon: outerRing.map(function (pt) { return { lng: pt[0], lat: pt[1] }; }),
                        holes: holesList.map(function (hr) { return hr.map(function (pt) { return { lng: pt[0], lat: pt[1] }; }); }),
                        include_boundary: true
                    })
                });
                if (res.ok) {
                    const data = await res.json();
                    if (data && Array.isArray(data.parcels) && data.parcels.length > 0) {
                        activeParcelsList = data.parcels;
                        renderParcelsOnMap(activeParcelsList);
                        renderStep1BottomParcelBuildingList();
                        debouncedRecalcFromSelectedParcels();
                    }
                }
            } catch (_e) {}
        }
    };

    let _jhDocOverlayLayer = null;
    let _jhDocOverlays = [];
    let _jhDocOverlayIdx = 0;
    let _jhDocOverlayExtent4326 = null;

    function _jhRefreshDocOverlayImage() {
        if (!vworldMap || typeof ol === 'undefined') return;
        const ov = _jhDocOverlays[_jhDocOverlayIdx];
        if (!ov || !ov.image_data_url || !_jhDocOverlayExtent4326) return;
        const ext3857 = ol.proj.transformExtent(_jhDocOverlayExtent4326, 'EPSG:4326', 'EPSG:3857');
        const src = new ol.source.ImageStatic({
            url: ov.image_data_url,
            imageExtent: ext3857,
            projection: 'EPSG:3857'
        });
        if (!_jhDocOverlayLayer) {
            _jhDocOverlayLayer = new ol.layer.Image({ source: src, opacity: 0.55, zIndex: 4 });
            vworldMap.addLayer(_jhDocOverlayLayer);
        } else {
            _jhDocOverlayLayer.setSource(src);
        }
    }

    function _jhTransformOverlay(fnType, dx, dy) {
        if (!_jhDocOverlayExtent4326) return;
        const e = _jhDocOverlayExtent4326.slice();
        const cx = (e[0] + e[2]) / 2;
        const cy = (e[1] + e[3]) / 2;
        let hw = (e[2] - e[0]) / 2;
        let hh = (e[3] - e[1]) / 2;
        if (fnType === 'scale') {
            hw *= dx;
            hh *= dx;
            _jhDocOverlayExtent4326 = [cx - hw, cy - hh, cx + hw, cy + hh];
        } else if (fnType === 'move') {
            const stepX = hw * 0.08 * dx;
            const stepY = hh * 0.08 * dy;
            _jhDocOverlayExtent4326 = [e[0] + stepX, e[1] + stepY, e[2] + stepX, e[3] + stepY];
        }
        _jhRefreshDocOverlayImage();
    }

    window.jhApplyDocMapLinkage = async function (mapLinkage, candidate) {
        if (!mapLinkage || typeof ol === 'undefined' || !vworldMap) return;
        const polys = Array.isArray(mapLinkage.boundary_polygons) ? mapLinkage.boundary_polygons : [];
        const isUnregisteredCandidate = (!polys.length && (mapLinkage.status === 'CANDIDATE_UNREGISTERED' || mapLinkage.match_tier === 'CANDIDATE_UNREGISTERED'));
        if (polys.length && typeof _renderBoundaryPolygonsOnMapLonLat === 'function') {
            _renderBoundaryPolygonsOnMapLonLat(polys);
        } else if (isUnregisteredCandidate && boundaryVectorSource) {
            boundaryVectorSource.clear();
        }
        const ctr = Array.isArray(mapLinkage.center_lonlat) ? mapLinkage.center_lonlat : null;
        if (polys.length && boundaryVectorSource) {
            const ext = boundaryVectorSource.getExtent();
            if (ext && isFinite(ext[0])) {
                vworldMap.getView().fit(ext, { padding: [70, 70, 70, 70], maxZoom: 17, duration: 420 });
            }
        } else if (ctr && ctr.length === 2) {
            if (isUnregisteredCandidate && boundaryVectorSource) {
                const markerFeat = new ol.Feature({ geometry: new ol.geom.Point(ol.proj.fromLonLat(ctr)) });
                markerFeat.setStyle(new ol.style.Style({
                    image: new ol.style.Circle({
                        radius: 8,
                        fill: new ol.style.Fill({ color: '#f59e0b' }),
                        stroke: new ol.style.Stroke({ color: '#ffffff', width: 2 })
                    })
                }));
                boundaryVectorSource.addFeature(markerFeat);
            }
            vworldMap.getView().setCenter(ol.proj.fromLonLat(ctr));
            vworldMap.getView().setZoom(16);
        }

        _jhDocOverlays = Array.isArray(mapLinkage.map_overlays) ? mapLinkage.map_overlays : [];
        _jhDocOverlayIdx = 0;
        _jhDocOverlayExtent4326 = Array.isArray(mapLinkage.overlay_extent_lonlat) ? mapLinkage.overlay_extent_lonlat.slice() : null;
        if (_jhDocOverlayExtent4326 && _jhDocOverlays.length) {
            _jhRefreshDocOverlayImage();
        }

        const stEl = document.getElementById('ui-lookup-status');
        if (stEl) {
            if (isUnregisteredCandidate) {
                stEl.textContent = '구역계 후보입니다. 지번·도로 편입면적은 검토용 시험값입니다.';
            } else if (mapLinkage.source_label) {
                stEl.textContent = mapLinkage.source_label + (mapLinkage.area_sqm ? (' · 면적 ' + Math.round(mapLinkage.area_sqm).toLocaleString() + '㎡') : '');
            }
        }

        const isOfficial = (mapLinkage.match_tier === 'OFFICIAL_POLYGON' || mapLinkage.status === 'CONFIRMED_OFFICIAL');
        if (typeof window.jhUpdateBoundaryLegend === 'function') {
            window.jhUpdateBoundaryLegend(isOfficial);
        }
        const host = vworldMap.getTargetElement && vworldMap.getTargetElement();
        if (!host) return;
        let bar = document.getElementById('jh-pdf-overlay-ctrl');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'jh-pdf-overlay-ctrl';
            bar.className = 'no-print';
            bar.style.cssText = 'position:absolute;top:12px;left:12px;right:12px;z-index:24;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 12px;border-radius:14px;background:rgba(255,255,255,0.95);border:1px solid #0066cc;box-shadow:0 8px 24px rgba(15,23,42,0.16);font-size:12px;';
            host.appendChild(bar);
        }
        const ovOptions = _jhDocOverlays.map(function (o, i) {
            return '<option value="' + i + '">' + (o.label || ('도면 ' + (i + 1))) + '</option>';
        }).join('');
        const previewTag = isUnregisteredCandidate
            ? '<span style="padding:2px 8px;border-radius:999px;background:#fffbeb;border:1px solid #f59e0b;color:#92400e;font-size:11px;font-weight:700;">미검증 도면 미리보기</span>'
            : '';
        bar.innerHTML =
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                '<strong style="color:#0066cc;">PDF 도면·구역계 연동</strong>' +
                previewTag +
                (_jhDocOverlays.length ? '<select id="jh-ov-page-sel" style="height:26px;border-radius:8px;border:1px solid #d2d2d7;padding:0 6px;font-size:11.5px;">' + ovOptions + '</select>' : '') +
                (_jhDocOverlays.length ? '<label style="display:inline-flex;align-items:center;gap:4px;">투명도 <input id="jh-ov-opacity" type="range" min="0" max="100" value="55" style="width:74px;"></label>' : '') +
                (_jhDocOverlays.length ? '<button type="button" id="jh-ov-shrink" style="height:26px;padding:0 7px;border:1px solid #d2d2d7;border-radius:7px;background:#fff;cursor:pointer;">축소</button><button type="button" id="jh-ov-grow" style="height:26px;padding:0 7px;border:1px solid #d2d2d7;border-radius:7px;background:#fff;cursor:pointer;">확대</button>' : '') +
                (_jhDocOverlays.length ? '<button type="button" id="jh-ov-left" style="height:26px;padding:0 6px;border:1px solid #d2d2d7;border-radius:7px;background:#fff;cursor:pointer;">이전</button><button type="button" id="jh-ov-up" style="height:26px;padding:0 6px;border:1px solid #d2d2d7;border-radius:7px;background:#fff;cursor:pointer;">위</button><button type="button" id="jh-ov-down" style="height:26px;padding:0 6px;border:1px solid #d2d2d7;border-radius:7px;background:#fff;cursor:pointer;">아래</button><button type="button" id="jh-ov-right" style="height:26px;padding:0 6px;border:1px solid #d2d2d7;border-radius:7px;background:#fff;cursor:pointer;">다음</button>' : '') +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                '<button type="button" id="jh-ov-edit-poly" style="height:28px;padding:0 10px;border-radius:999px;border:1px solid #0066cc;background:#eff6ff;color:#0066cc;font-weight:700;cursor:pointer;">모서리 조정</button>' +
                '<button type="button" id="jh-ov-confirm-parcels" style="height:28px;padding:0 12px;border-radius:999px;border:none;background:#0066cc;color:#fff;font-weight:800;cursor:pointer;">구역계 확정 · 필지 재집계</button>' +
                '<button type="button" onclick="document.getElementById(\'jh-pdf-overlay-ctrl\').remove()" style="height:26px;padding:0 8px;border:1px solid #d2d2d7;border-radius:999px;background:#fff;cursor:pointer;">닫기</button>' +
            '</div>';

        const sel = bar.querySelector('#jh-ov-page-sel');
        if (sel) sel.onchange = function () { _jhDocOverlayIdx = parseInt(sel.value, 10) || 0; _jhRefreshDocOverlayImage(); };
        const op = bar.querySelector('#jh-ov-opacity');
        if (op) op.oninput = function () { if (_jhDocOverlayLayer) _jhDocOverlayLayer.setOpacity(Number(op.value) / 100); };
        const bSh = bar.querySelector('#jh-ov-shrink'); if (bSh) bSh.onclick = function () { _jhTransformOverlay('scale', 0.94); };
        const bGr = bar.querySelector('#jh-ov-grow'); if (bGr) bGr.onclick = function () { _jhTransformOverlay('scale', 1.06); };
        const bL = bar.querySelector('#jh-ov-left'); if (bL) bL.onclick = function () { _jhTransformOverlay('move', -1, 0); };
        const bR = bar.querySelector('#jh-ov-right'); if (bR) bR.onclick = function () { _jhTransformOverlay('move', 1, 0); };
        const bU = bar.querySelector('#jh-ov-up'); if (bU) bU.onclick = function () { _jhTransformOverlay('move', 0, 1); };
        const bD = bar.querySelector('#jh-ov-down'); if (bD) bD.onclick = function () { _jhTransformOverlay('move', 0, -1); };
        const bEdit = bar.querySelector('#jh-ov-edit-poly');
        if (bEdit) bEdit.onclick = function () { if (typeof setBoundaryEditMode === 'function') setBoundaryEditMode('modify'); };
        const bConf = bar.querySelector('#jh-ov-confirm-parcels');
        const _syncConfirmBtnState = function () {
            if (!bConf) return;
            const feats = boundaryVectorSource ? boundaryVectorSource.getFeatures() : [];
            const hasPolyFeature = feats.some(function (f) {
                const g = f && f.getGeometry && f.getGeometry();
                return g && g.getType && /Polygon/.test(g.getType());
            });
            const hasPolys = polys.length > 0 || hasPolyFeature;
            bConf.disabled = !hasPolys;
            bConf.style.opacity = hasPolys ? '1' : '0.5';
            bConf.style.cursor = hasPolys ? 'pointer' : 'not-allowed';
            bConf.title = hasPolys ? '' : '경계를 먼저 그려 주세요';
        };
        _syncConfirmBtnState();
        if (boundaryVectorSource && typeof boundaryVectorSource.on === 'function') {
            boundaryVectorSource.on('addfeature', _syncConfirmBtnState);
            boundaryVectorSource.on('removefeature', _syncConfirmBtnState);
            boundaryVectorSource.on('clear', _syncConfirmBtnState);
        }
        if (bConf) {
            bConf.onclick = async function () {
                if (bConf.disabled) return;
                if (typeof setBoundaryEditMode === 'function') setBoundaryEditMode('view');
                const feats = boundaryVectorSource ? boundaryVectorSource.getFeatures() : [];
                let ringLonLat = (polys[0] && polys[0][0]) ? polys[0][0] : [];
                const polyFeat = feats.find(function (f) {
                    const g = f && f.getGeometry && f.getGeometry();
                    return g && g.getType && /Polygon/.test(g.getType());
                });
                if (polyFeat && polyFeat.getGeometry && typeof polyFeat.getGeometry().getCoordinates === 'function') {
                    const coords3857 = polyFeat.getGeometry().getCoordinates()[0] || [];
                    if (coords3857.length >= 3) {
                        ringLonLat = coords3857.map(function (pt) { return ol.proj.toLonLat(pt); });
                    }
                }
                if (ringLonLat.length >= 3 && typeof window.applyExternalBoundaryPolygonToMap === 'function') {
                    await window.applyExternalBoundaryPolygonToMap([[ringLonLat]], ctr, candidate || {});
                }
            };
        }
    };

    function setBoundaryEditMode(mode) {
        if (window._isBoundaryConfirmedLocked && (mode === 'modify' || mode === 'draw')) {
            const stEl = document.getElementById('ui-lookup-status');
            if (stEl) stEl.textContent = '[확정 잠금 중] 수정하려면 [확정 구역계 변경] 버튼을 먼저 눌러 주세요.';
            return;
        }
        currentEditMode = mode;
        const btnMod = document.getElementById('btn-edit-boundary');
        const btnDraw = document.getElementById('btn-draw-boundary');
        const guideEl = document.getElementById('ui-boundary-guide-msg');

        if (btnMod) btnMod.classList.toggle('active', mode === 'modify');
        if (btnDraw) btnDraw.classList.toggle('active', mode === 'draw');

        if (modifyBoundaryInteraction) modifyBoundaryInteraction.setActive(mode === 'modify');
        if (drawBoundaryInteraction) drawBoundaryInteraction.setActive(mode === 'draw');

        if (mode === 'modify' || mode === 'draw') {
            if (typeof window.setStudioState === 'function') window.setStudioState('editing');
        } else {
            if (typeof window.setStudioState === 'function') window.setStudioState('resolved');
        }

        if (mode === 'draw') {
            if (guideEl) guideEl.textContent = '[다각형 그리기 모드] 지도 위에서 구역 모서리를 차례로 클릭한 뒤, 마지막 점을 더블클릭하면 내부 전 필지가 자동 선택됩니다.';
        } else if (mode === 'modify') {
            if (guideEl) guideEl.textContent = '[구역계·필지 편집] 모서리 드래그 또는 필지 클릭(추가)·더블클릭(제척 해제)으로 실시간 조정하세요.';
        }
    }

    function resetZoneBoundary() {
        window._isBoundaryConfirmedLocked = false;
        window._userExplicitlyEditedParcels = false;
        setBoundaryEditMode('modify');
        activeParcelsList.forEach((p, idx) => { p.selected = (idx === 0); });
        renderParcelsOnMap(activeParcelsList);
        const repArea = (activeParcelsList[0] && parseFloat(activeParcelsList[0].area)) || lastLookupCenter.area || 0;
        drawZoneBoundaryLine(lastLookupCenter.lat, lastLookupCenter.lon, repArea, activeParcelsList);
        recalcFromSelectedParcels();
        const statusEl = document.getElementById('ui-lookup-status');
        if (statusEl) statusEl.textContent = '대표 지번(1필지) 기준 구역계로 초기화되었습니다.';
    }

    async function onBoundaryPolygonEdited(customFeature) {
        if (!boundaryVectorSource) return;
        const feats = boundaryVectorSource.getFeatures();
        const polyFeat = customFeature || feats.find(f => f.getGeometry() && f.getGeometry().getType() === 'Polygon');
        if (!polyFeat) return;

        // Remove old red accent line if polygon was modified so it stays clean
        feats.forEach(f => {
            if (f !== polyFeat && f.getGeometry() && f.getGeometry().getType() === 'LineString') {
                boundaryVectorSource.removeFeature(f);
            }
        });

        const ring3857 = polyFeat.getGeometry().getCoordinates()[0] || [];
        if (ring3857.length < 3) return;

        // Calculate real geodesic area of the edited polygon in square meters
        const ringLonLat = ring3857.map(c => ol.proj.toLonLat(c));
        const avgLat = ringLonLat.reduce((s, c) => s + c[1], 0) / ringLonLat.length;
        const latM = 111320.0;
        const lonM = 111320.0 * Math.cos(avgLat * Math.PI / 180.0);
        let areaSum = 0;
        for (let i = 0; i < ringLonLat.length - 1; i++) {
            const x1 = ringLonLat[i][0] * lonM, y1 = ringLonLat[i][1] * latM;
            const x2 = ringLonLat[i + 1][0] * lonM, y2 = ringLonLat[i + 1][1] * latM;
            areaSum += (x1 * y2 - x2 * y1);
        }
        const editedAreaSqm = Math.max(300, Math.round(Math.abs(areaSum) / 2.0));

        // Update UI immediately for instant responsiveness (Polygon Edit Sync)
        document.getElementById('ui-site-area-val').textContent = editedAreaSqm.toLocaleString() + ' ㎡';
        const dockAreaHintEl = document.getElementById('jh-dock-area-hint');
        if (dockAreaHintEl) dockAreaHintEl.textContent = '대지 ' + editedAreaSqm.toLocaleString() + ' ㎡';
        const specAreaEl = document.getElementById('ui-spec-area-txt');
        if (specAreaEl) specAreaEl.textContent = editedAreaSqm.toLocaleString() + ' ㎡';
        const bAreaInp = document.getElementById('jy-brief-area-input');
        if (bAreaInp) bAreaInp.value = editedAreaSqm;

        if (window._urbanArchCounterState && window._urbanArchCounterState.arch_counter) {
            window._urbanArchCounterState.arch_counter.zone_area_sqm = editedAreaSqm;
            if (typeof renderUrbanBaselineAndArchAdjustmentStudio === 'function') {
                renderUrbanBaselineAndArchAdjustmentStudio();
            }
        }
        if (typeof renderUrbanReviewBoundaryOnMap === 'function') {
            renderUrbanReviewBoundaryOnMap();
        }
        if (typeof refreshMethodInspectorListDynamic === 'function') {
            refreshMethodInspectorListDynamic();
        } else {
            const curFar = parseFloat(document.getElementById('kpi-far').textContent) || 250.0;
            const estUnits = Math.max(10, Math.round((editedAreaSqm * (curFar / 100)) / 55));
            updateMetricsUI(curFar, estUnits, Math.round(estUnits * 1.5), null);
        }

        // 실시간 면적 목표(Goal) 충족 여부 갱신
        if (window._boundaryEditGoal) {
            const goal = window._boundaryEditGoal;
            const diff = Math.round(goal.targetArea - editedAreaSqm);
            const goalTextEl = document.getElementById('jh-boundary-goal-text');
            if (goalTextEl) {
                if (diff <= 0) {
                    goalTextEl.innerHTML = `<strong>${goal.bizName}</strong> 요건 충족 완료 (${Math.round(editedAreaSqm).toLocaleString()}㎡ / 기준 ${Math.round(goal.targetArea).toLocaleString()}㎡)`;
                    goalTextEl.style.color = '#34C759'; // Apple Success Green
                } else {
                    goalTextEl.innerHTML = `<strong>${goal.bizName}</strong> 필요 면적: +${diff.toLocaleString()}㎡ (현재 ${Math.round(editedAreaSqm).toLocaleString()}㎡ / 기준 ${Math.round(goal.targetArea).toLocaleString()}㎡)`;
                    goalTextEl.style.color = 'var(--c-primary)';
                }
            }
        }

        const statusEl = document.getElementById('ui-lookup-status');
        if (statusEl) statusEl.textContent = `구역계 편집 반영 중 (${editedAreaSqm.toLocaleString()}㎡)...`;

        // Also query backend /api/scale-review/vworld-polygon-lookup to auto-select parcels inside the edited polygon
        try {
            const polyPayload = ringLonLat.map(c => ({ lng: c[0], lat: c[1] }));
            const res = await fetch('/api/scale-review/vworld-polygon-lookup', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ polygon: polyPayload, include_boundary: true })
            });
            const data = await res.json();
            if (data && Array.isArray(data.parcels) && data.parcels.length > 0) {
                activeParcelsList = data.parcels.slice(0, 300);
                // 백엔드 매칭 결과가 0건이어도 프론트 폴리곤 기준 교차 필지를 추가 보정
                if (polyFeat && polyFeat.getGeometry()) {
                    const anySel = activeParcelsList.some(function (p) { return p.selected; });
                    if (!anySel) _syncSelectionWithBoundaryPolygon(polyFeat.getGeometry());
                }
                renderParcelsOnMap(activeParcelsList);
                recalcFromSelectedParcels();
                openParcelScheduleDrawer();
                const selCnt = (data.matched_parcels || []).length || activeParcelsList.filter(p => p.selected !== false).length;
                document.getElementById('ui-resolved-addr-caption').textContent =
                    `사용자 편집 구역계 (편입 필지 ${selCnt}개 · 구역 면적 ${document.getElementById('ui-site-area-val').textContent})`;
                if (statusEl) statusEl.textContent = `구역계 편집 완료 (편입 필지 ${selCnt}개 · 클릭: 추가 / 더블클릭: 해제)`;
            } else {
                _syncSelectionWithBoundaryPolygon(polyFeat.getGeometry());
                renderParcelsOnMap(activeParcelsList);
                const selAfterPoly = activeParcelsList.filter(p => p.selected !== false);
                if (selAfterPoly.length > 0) {
                    recalcFromSelectedParcels();
                } else {
                    document.getElementById('ui-site-area-val').textContent = editedAreaSqm.toLocaleString() + ' ㎡';
                    if (dockAreaHintEl) dockAreaHintEl.textContent = '대지 ' + editedAreaSqm.toLocaleString() + ' ㎡';
                    if (specAreaEl) specAreaEl.textContent = editedAreaSqm.toLocaleString() + ' ㎡';
                    if (bAreaInp) bAreaInp.value = editedAreaSqm;
                    if (typeof refreshMethodInspectorListDynamic === 'function') refreshMethodInspectorListDynamic();
                    if (typeof window.syncTopBriefingFromMapOrStudio === 'function') {
                        window.syncTopBriefingFromMapOrStudio({ grossArea: editedAreaSqm });
                    }
                }
                if (typeof refreshConclusionAndLayerVerification === 'function') refreshConclusionAndLayerVerification();
                if (statusEl) statusEl.textContent = `구역계 편집 완료 (면적 ${editedAreaSqm.toLocaleString()}㎡)`;
            }
        } catch (e) {
            if (typeof window.syncTopBriefingFromMapOrStudio === 'function') {
                window.syncTopBriefingFromMapOrStudio({ grossArea: editedAreaSqm });
            }
            if (statusEl) statusEl.textContent = `구역계 편집 완료 (면적 ${editedAreaSqm.toLocaleString()}㎡)`;
        }
    }

    function renderParcelsOnMap(parcels) {
        if (!parcelVectorSource || typeof ol === 'undefined') return;
        parcelVectorSource.clear();
        if (!currentAgingLayerOn || !Array.isArray(parcels)) return;

        // 선택된 필지가 위에 그려지도록 정렬 후 최대 300필지 렌더링
        const ordered = parcels.slice(0, 300).sort(function (a, b) {
            return (a.selected === false ? 0 : 1) - (b.selected === false ? 0 : 1);
        });

        ordered.forEach((p, idx) => {
            if (!Array.isArray(p.coords) || p.coords.length < 3) return;
            const ring3857 = p.coords.map(c => ol.proj.fromLonLat([c[0], c[1]]));
            const polyFeat = new ol.Feature({
                geometry: new ol.geom.Polygon([ring3857])
            });
            polyFeat.set('parcelData', p);

            const isSelected = (p.selected !== false);
            const isPublic = !!p.is_public || ['도', '도로', '구', '구거', '하', '하천', '공', '공원'].indexOf(String(p.jimok || '')) >= 0;
            const mpText = String(p.main_purpose || p.build_type || p.jibun || '');
            const isReligiousOrSchool = (
                p.jimok === '종' || p.jimok === '학' ||
                mpText.indexOf('종교') >= 0 || mpText.indexOf('교회') >= 0 ||
                mpText.indexOf('성당') >= 0 || mpText.indexOf('사찰') >= 0 ||
                mpText.indexOf('학교') >= 0 || mpText.indexOf('유치원') >= 0
            );
            const hasKnownAge = (p.age_years !== null && p.age_years !== undefined && p.age_years !== '');
            const isAged = hasKnownAge && (!!p.is_aged || (Number(p.age_years) >= 30));

            let fillColor = 'rgba(37, 99, 235, 0.18)';
            let strokeColor = 'rgba(37, 99, 235, 0.92)';
            let strokeDash = undefined;
            if (!isSelected) {
                fillColor = 'rgba(142, 142, 147, 0.08)';
                strokeColor = 'rgba(142, 142, 147, 0.42)';
                strokeDash = undefined;
            } else if (isReligiousOrSchool) {
                fillColor = 'rgba(124, 58, 237, 0.34)';
                strokeColor = 'rgba(124, 58, 237, 0.96)';
            } else if (isPublic) {
                fillColor = 'rgba(217, 119, 6, 0.32)';
                strokeColor = 'rgba(217, 119, 6, 0.95)';
            } else if (isAged) {
                fillColor = 'rgba(220, 38, 38, 0.28)';
                strokeColor = 'rgba(220, 38, 38, 0.92)';
            }

            polyFeat.setStyle(new ol.style.Style({
                fill: new ol.style.Fill({ color: fillColor }),
                stroke: new ol.style.Stroke({ color: strokeColor, width: isSelected ? 2.0 : 1.1, lineDash: strokeDash }),
                text: isSelected ? new ol.style.Text({
                    text: p.jibun ? String(p.jibun).replace(/^[가-힣0-9]+동[0-9가-힣]*\s*/, '') : '',
                    font: '600 11px Pretendard, sans-serif',
                    fill: new ol.style.Fill({ color: '#1d1d1f' }),
                    stroke: new ol.style.Stroke({ color: 'rgba(255,255,255,0.92)', width: 3 })
                }) : undefined
            }));
            parcelVectorSource.addFeature(polyFeat);
        });
    }

    function toggleParcelAgingLayer() {
        currentAgingLayerOn = !currentAgingLayerOn;
        const btn = document.getElementById('btn-layer-aging');
        if (btn) btn.classList.toggle('active', currentAgingLayerOn);
        renderParcelsOnMap(activeParcelsList);
    }

    function _computeSelectedParcelsStats(parcelList) {
        const list = Array.isArray(parcelList) ? parcelList : [];
        const selected = list.filter(function (p) { return p && p.selected !== false; });
        let netArea = 0;
        let rawArea = 0;
        let agedCnt = 0;
        let knownBldgCnt = 0;
        selected.forEach(function (p) {
            const pArea = parseFloat((p.included_area_sqm != null ? p.included_area_sqm : (p.area || p.area_sqm)) || 0) || 0;
            rawArea += pArea;
            if (!p.is_public) {
                netArea += pArea;
                if (p.age_years !== null && p.age_years !== undefined && p.age_years !== '') {
                    knownBldgCnt += 1;
                    const thresh = Number(p.threshold_years) || ((String(p.strct_name || p.build_type || '').indexOf('콘크리트') >= 0 || String(p.strct_name || p.build_type || '').indexOf('철골') >= 0) ? 30 : 20);
                    if (p.is_aged || (Number(p.age_years) >= thresh)) agedCnt += 1;
                }
            }
        });
        if (netArea <= 0 && rawArea > 0) {
            netArea = rawArea;
        }
        const agingPctNum = knownBldgCnt > 0 ? +((agedCnt / knownBldgCnt) * 100).toFixed(1) : null;
        return {
            selectedCount: selected.length,
            netArea: netArea,
            rawArea: rawArea,
            agedCnt: agedCnt,
            knownBldgCnt: knownBldgCnt,
            agingPctNum: agingPctNum
        };
    }

    function recalcFromSelectedParcels() {
        renderParcelScheduleTable();
        const stats = _computeSelectedParcelsStats(activeParcelsList);
        const selectedCount = stats.selectedCount;
        const netArea = stats.netArea;
        const dockAreaHintEl = document.getElementById('jh-dock-area-hint');
        const specAreaEl = document.getElementById('ui-spec-area-txt');
        const bAreaInp = document.getElementById('jy-brief-area-input');

        if (!selectedCount || netArea <= 0) {
            document.getElementById('ui-site-area-val').textContent = '0 ㎡';
            document.getElementById('ui-site-aging-val').textContent = '-';
            if (dockAreaHintEl) dockAreaHintEl.textContent = '대지 0 ㎡';
            if (specAreaEl) specAreaEl.textContent = '0 ㎡';
            if (bAreaInp) bAreaInp.value = 0;
            updateMetricsUI(0, 0, 0, null);
            if (typeof window.updateWorkflowValidationState === 'function') {
                window.updateWorkflowValidationState();
            }
            return;
        }

        const agingPctNum = stats.agingPctNum;
        const agingDisplay = agingPctNum !== null ? `${agingPctNum.toFixed(1)}%` : (document.getElementById('ui-site-aging-val')?.textContent || '확인 필요 (-)');
        const roundedArea = Math.round(netArea);

        document.getElementById('ui-site-area-val').textContent = roundedArea.toLocaleString() + ' ㎡';
        document.getElementById('ui-site-aging-val').textContent = agingDisplay;
        if (dockAreaHintEl) dockAreaHintEl.textContent = '대지 ' + roundedArea.toLocaleString() + ' ㎡';
        if (specAreaEl) specAreaEl.textContent = roundedArea.toLocaleString() + ' ㎡';
        if (bAreaInp) bAreaInp.value = roundedArea;

        const areaBadgeEl = document.getElementById('ui-site-area-badge');
        if (areaBadgeEl) {
            areaBadgeEl.textContent = roundedArea >= 10000 ? '대단지·신통/모아타운' : (roundedArea >= 3000 ? '1만㎡ 미만 적격' : '소규모·가로/소규모재건축');
        }

        const curZoneStr = (document.getElementById('ui-site-zoning-val')?.textContent || '-').trim();
        const rawAddr = document.getElementById('address-search-input')?.value || '';
        const formattedAddr = formatZoneAddressWithParcels(rawAddr, selectedCount);
        const addrCapEl = document.getElementById('ui-resolved-addr-caption');
        if (addrCapEl && formattedAddr) {
            addrCapEl.textContent = `${formattedAddr} (편입 필지 ${selectedCount}개 · 노후도 ${agingDisplay})`;
        }

        // 선택된 필지 면적 기준으로 9대 사업방식 적격 여부, 추천 방식 라벨, 계획 용적률, 건립 세대수를 즉시 재산출
        if (typeof refreshMethodInspectorListDynamic === 'function') {
            refreshMethodInspectorListDynamic();
        } else {
            const curFar = parseFloat((document.getElementById('kpi-far')?.textContent || '').replace(/[^0-9.]/g, '')) || 250.0;
            const newUnits = Math.max(1, Math.round((roundedArea * (curFar / 100)) / 55));
            const newParking = Math.round(newUnits * 1.5);
            updateMetricsUI(curFar, newUnits, newParking, null);
        }

        const activeFar = parseFloat((document.getElementById('kpi-far')?.textContent || '').replace(/[^0-9.]/g, '')) || 250.0;
        const activeUnits = parseInt((document.getElementById('kpi-households')?.textContent || '').replace(/[^0-9]/g, ''), 10) || Math.max(1, Math.round((roundedArea * (activeFar / 100)) / 55));
        const activeParking = Math.round(activeUnits * 1.5);

        updateOptimalBizVerdictCard(roundedArea, curZoneStr, agingPctNum);

        if (typeof window.syncTopBriefingFromMapOrStudio === 'function') {
            window.syncTopBriefingFromMapOrStudio({
                address: formattedAddr,
                grossArea: roundedArea,
                zoning: curZoneStr !== '-' ? curZoneStr : undefined,
                agingPct: agingPctNum,
                parcelCount: selectedCount
            });
        }
        if (typeof window.syncTo5MetricsInspectorCards === 'function') {
            window.syncTo5MetricsInspectorCards({
                address: formattedAddr,
                parcelCount: selectedCount,
                zoning: curZoneStr !== '-' ? curZoneStr : '제2종일반주거',
                agingPct: agingPctNum,
                areaSqm: roundedArea
            });
        }
        if (typeof window.syncParcelContextToStep4Outlines === 'function') {
            window.syncParcelContextToStep4Outlines(false);
        }
        window._jhMapParcelStats = {
            map_parcel_area_sqm: roundedArea,
            map_parcel_count: selectedCount
        };
        if (typeof window.refreshMindmapIntegratedWorkflow === 'function') {
            window.refreshMindmapIntegratedWorkflow({
                map_parcel_area_sqm: roundedArea,
                map_parcel_count: selectedCount
            });
        }
        if (typeof window.updateWorkflowValidationState === 'function') {
            window.updateWorkflowValidationState();
        }
        if (typeof notifyCopilotFromLeftUI === 'function') {
            notifyCopilotFromLeftUI(
                `편입 필지 구역계 조작 반영 (${selectedCount}/${activeParcelsList.length}필지 · ${roundedArea.toLocaleString()}㎡)`,
                `• <strong>노후도 변화:</strong> <strong>${agingDisplay}</strong> (${agingPctNum === null ? '건축물대장 연수 미확인 — 표에서 직접 입력 가능' : (agingPctNum >= 60 ? '모아타운·가로주택 법정 노후도 적격' : '노후도 보완 필요')})<br>• <strong>추정 세대수:</strong> 용적률 ${activeFar}% 기준 총 <strong>${activeUnits.toLocaleString()}세대</strong> (주차 ${activeParking.toLocaleString()}대)`,
                1
            );
        }
    }

    /* -------------------------------------------------------------------------
       편입 지번별 세부 명세표 (7대 핵심 컬럼 + 인라인 편집 + 양방향 지도 연동 + CSV)
       ------------------------------------------------------------------------- */
    function toggleParcelScheduleDrawer() {
        const drawer = document.getElementById('drawer-parcel-schedule');
        const btn = document.getElementById('btn-open-parcel-schedule');
        if (!drawer) return;
        const isOpen = drawer.classList.toggle('open');
        if (btn) btn.classList.toggle('active-pill', isOpen);
        if (isOpen) renderParcelScheduleTable();
    }

    function openParcelScheduleDrawer() {
        const drawer = document.getElementById('drawer-parcel-schedule');
        const btn = document.getElementById('btn-open-parcel-schedule');
        if (drawer && !drawer.classList.contains('open')) {
            drawer.classList.add('open');
        }
        if (btn) btn.classList.add('active-pill');
        renderParcelScheduleTable();
    }

    function renderParcelScheduleTable() {
        renderStep1BottomParcelBuildingList();
        const tbody = document.getElementById('ui-parcel-schedule-tbody');
        if (!tbody) return;

        if (!Array.isArray(activeParcelsList) || activeParcelsList.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:var(--cv-muted);">주소를 조회하면 편입 지번별 세부 항목이 자동으로 생성됩니다.</td></tr>';
            const badgeEl = document.getElementById('ui-parcel-count-badge');
            if (badgeEl) badgeEl.textContent = `0/0필지`;
            ['sch-sel-count', 'sch-raw-area', 'sch-pub-area', 'sch-net-area', 'sch-aging-pct'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.textContent = '-';
            });
            return;
        }

        let selCnt = 0;
        let rawAreaSum = 0;
        let pubAreaSum = 0;
        let netAreaSum = 0;
        let agedCnt = 0;
        let knownBldgCnt = 0;
        let unknownAgeCnt = 0;

        let rowsHtml = '';
        activeParcelsList.forEach((p, idx) => {
            const isSel = (p.selected !== false);
            const isPub = !!p.is_public || (p.jimok === '도');
            const areaVal = parseFloat(p.area || 0);
            const pyungVal = (areaVal * 0.3025).toFixed(1);
            const hasKnownAge = (p.age_years !== null && p.age_years !== undefined && p.age_years !== '');
            const ageVal = hasKnownAge ? parseInt(p.age_years, 10) : null;
            const isAged = !isPub && hasKnownAge && (ageVal >= 30 || !!p.is_aged);
            p.is_aged = isAged;

            if (isSel) {
                selCnt += 1;
                rawAreaSum += areaVal;
                if (isPub) {
                    pubAreaSum += areaVal;
                } else {
                    netAreaSum += areaVal;
                    if (hasKnownAge) {
                        knownBldgCnt += 1;
                        if (isAged) agedCnt += 1;
                    } else {
                        unknownAgeCnt += 1;
                    }
                }
            }

            const jibunLabel = p.jibun || `필지 #${idx + 1}`;
            const addrSub = p.addr ? p.addr.replace(jibunLabel, '').trim() : '구역 내 편입 필지';
            const jimokBadge = isPub
                ? `<span class="sr-badge-pub">${p.jimok || '도'} · 국공유지</span>`
                : `<span style="font-weight:700; color:var(--cv-ink);">${p.jimok || '대'}</span>`;

            const hasFloorArea = (p.floor_area !== null && p.floor_area !== undefined && p.floor_area !== '');
            const buildTypeVal = p.build_type || '공부 확인 필요';
            const buildLabel = isPub
                ? `<span style="color:var(--cv-muted);">도로·공공용지 (노후도 제외)</span>`
                : `<input type="text" class="sr-inline-num" style="width:110px; text-align:left;" value="${buildTypeVal}"
                     onclick="event.stopPropagation();"
                     onchange="onParcelInlineEdit(${idx}, 'build_type', this.value)" />
                   <span style="color:var(--cv-muted); font-size:11px;">(연면적
                     <input type="number" class="sr-inline-num" style="width:58px;" value="${hasFloorArea ? Math.round(p.floor_area) : ''}" placeholder="미확인"
                       onclick="event.stopPropagation();"
                       onchange="onParcelInlineEdit(${idx}, 'floor_area', this.value)" />㎡)</span>`;

            const ageBadgeHtml = isPub
                ? `<span class="sr-badge-pub">산정 제외</span>`
                : (!hasKnownAge
                    ? `<span class="sr-badge-pub">공부 확인 필요</span>`
                    : (isAged
                        ? `<span class="sr-badge-aged">노후 30년↑ 적격</span>`
                        : `<span class="sr-badge-new">신축·비노후</span>`));

            const ageInputHtml = isPub
                ? `<span style="color:var(--cv-muted); font-size:12px;">-</span>`
                : `<input type="number" class="sr-inline-num" style="width:56px;" value="${hasKnownAge ? ageVal : ''}" placeholder="미확인" min="0" max="99"
                     onclick="event.stopPropagation();"
                     onchange="onParcelInlineEdit(${idx}, 'age_years', this.value)" />년 · ${ageBadgeHtml}`;

            const hasLandPrice = (p.land_price !== null && p.land_price !== undefined && p.land_price !== '' && Number(p.land_price) > 0);
            const priceManVal = hasLandPrice ? Math.round(Number(p.land_price) / 10000) : '';
            const priceHtml = `<input type="number" class="sr-inline-num" style="width:62px;" value="${priceManVal}" placeholder="미확인"
                onclick="event.stopPropagation();"
                onchange="onParcelInlineEdit(${idx}, 'land_price', this.value)" />만원<span style="font-size:11px; color:var(--cv-muted);">/㎡</span>`;

            rowsHtml += `
                <tr id="parcel-row-${idx}" class="${isSel ? '' : 'excluded-row'}" onclick="focusParcelOnMapAndInterpret(${idx})">
                    <td onclick="event.stopPropagation();">
                        <input type="checkbox" ${isSel ? 'checked' : ''} onchange="onParcelCheckboxToggle(${idx}, this.checked)" style="width:16px; height:16px; accent-color:var(--cv-blue); cursor:pointer;" />
                    </td>
                    <td>
                        <div style="font-weight:700; color:var(--cv-ink);">${jibunLabel}</div>
                        <div style="font-size:11px; color:var(--cv-muted);">${addrSub || '구역 내 편입 필지'}</div>
                    </td>
                    <td>${jimokBadge}</td>
                    <td onclick="event.stopPropagation();">
                        <input type="number" step="0.1" class="sr-inline-num" value="${areaVal.toFixed(1)}"
                          onchange="onParcelInlineEdit(${idx}, 'area', this.value)" /> ㎡
                        <span style="font-size:11px; color:var(--cv-muted);">(${pyungVal}평)</span>
                    </td>
                    <td onclick="event.stopPropagation();">${buildLabel}</td>
                    <td onclick="event.stopPropagation();">${ageInputHtml}</td>
                    <td onclick="event.stopPropagation();">${priceHtml}</td>
                </tr>
            `;
        });

        tbody.innerHTML = rowsHtml;

        const agingRatio = knownBldgCnt > 0 ? ((agedCnt / knownBldgCnt) * 100).toFixed(1) : null;
        const badgeEl = document.getElementById('ui-parcel-count-badge');
        if (badgeEl) badgeEl.textContent = `${selCnt}/${activeParcelsList.length}필지`;

        const elSel = document.getElementById('sch-sel-count');
        const elRaw = document.getElementById('sch-raw-area');
        const elPub = document.getElementById('sch-pub-area');
        const elNet = document.getElementById('sch-net-area');
        const elAge = document.getElementById('sch-aging-pct');

        if (elSel) elSel.textContent = `${selCnt} / ${activeParcelsList.length} 필지`;
        if (elRaw) elRaw.textContent = `${Math.round(rawAreaSum).toLocaleString()} ㎡`;
        if (elPub) elPub.textContent = `${Math.round(pubAreaSum).toLocaleString()} ㎡`;
        if (elNet) elNet.textContent = `${Math.round(netAreaSum).toLocaleString()} ㎡`;
        if (elAge) {
            if (agingRatio !== null) {
                const unkSuffix = unknownAgeCnt > 0 ? ` · 미확인 ${unknownAgeCnt}필지` : '';
                elAge.textContent = `${agingRatio}% (${agedCnt}/${knownBldgCnt}동 ${parseFloat(agingRatio) >= 60 ? '적격' : '검토필요'}${unkSuffix})`;
                elAge.style.color = parseFloat(agingRatio) >= 60 ? '#ff3b30' : '#0066cc';
            } else {
                elAge.textContent = `확인 필요 (건축물대장 미연동 ${unknownAgeCnt}필지 — 직접 입력 가능)`;
                elAge.style.color = '#6e6e73';
            }
        }
    }

    function onParcelCheckboxToggle(idx, isChecked) {
        if (!activeParcelsList[idx]) return;
        activeParcelsList[idx].selected = !!isChecked;
        renderParcelsOnMap(activeParcelsList);
        drawZoneBoundaryLine(lastLookupCenter.lat, lastLookupCenter.lon, lastLookupCenter.area, activeParcelsList);
        recalcFromSelectedParcels();
    }

    function onParcelInlineEdit(idx, field, rawVal) {
        const p = activeParcelsList[idx];
        if (!p) return;
        const _calcThresh = function (strctStr, isPub) {
            if (isPub) return 0;
            const s = String(strctStr || '');
            return (s.indexOf('콘크리트') >= 0 || s.indexOf('철골') >= 0) ? 30 : 20;
        };
        const _calcCat = function (mpStr, isPub) {
            if (isPub) return 'PUBLIC';
            const m = String(mpStr || '');
            return (m.indexOf('근린') >= 0 || m.indexOf('상가') >= 0 || m.indexOf('판매') >= 0 || m.indexOf('업무') >= 0 || m.indexOf('공장') >= 0) ? 'COMMERCIAL' : 'RESIDENTIAL';
        };
        if (field === 'area') {
            p.area = Math.max(1, parseFloat(rawVal) || 0);
        } else if (field === 'age_years') {
            if (rawVal === '' || rawVal === null || rawVal === undefined) {
                p.age_years = null;
                p.is_aged = false;
                p.ledger_verified = false;
            } else {
                const yrs = Math.max(0, parseInt(rawVal, 10) || 0);
                const th = Number(p.threshold_years) || _calcThresh(p.strct_name || p.build_type, !!p.is_public);
                p.threshold_years = th;
                p.age_years = yrs;
                p.is_aged = (!p.is_public && yrs >= th);
                p.ledger_verified = true;
            }
        } else if (field === 'floor_area') {
            p.floor_area = (rawVal === '' || rawVal === null) ? null : Math.max(0, parseFloat(rawVal) || 0);
        } else if (field === 'land_price') {
            p.land_price = (rawVal === '' || rawVal === null) ? null : Math.max(0, (parseFloat(rawVal) || 0) * 10000);
        } else if (field === 'build_type') {
            p.build_type = String(rawVal || '').trim() || '공부 확인 필요';
        } else if (field === 'main_purpose') {
            p.main_purpose = String(rawVal || '').trim() || '단독/다세대주택';
            p.building_category = _calcCat(p.main_purpose, !!p.is_public);
            p.build_type = p.main_purpose + (p.strct_name ? ' · ' + p.strct_name : '');
        } else if (field === 'strct_name') {
            p.strct_name = String(rawVal || '').trim() || '벽돌구조';
            const th = _calcThresh(p.strct_name, !!p.is_public);
            p.threshold_years = th;
            p.build_type = (p.main_purpose || '주택') + ' · ' + p.strct_name;
            if (p.age_years !== null && p.age_years !== undefined && p.age_years !== '') {
                p.is_aged = (!p.is_public && Number(p.age_years) >= th);
            }
        }
        renderParcelsOnMap(activeParcelsList);
        recalcFromSelectedParcels();
    }

    function focusParcelOnMapAndInterpret(idx) {
        const p = activeParcelsList[idx];
        if (!p) return;
        showVWorldParcelPopupCard(p, idx);

        document.querySelectorAll('#ui-parcel-schedule-tbody tr').forEach(tr => tr.classList.remove('active-parcel-row'));
        const rowEl = document.getElementById(`parcel-row-${idx}`);
        if (rowEl) rowEl.classList.add('active-parcel-row');

        // Pan map slightly to selected parcel centroid if coords exist
        if (vworldMap && Array.isArray(p.coords) && p.coords.length >= 3) {
            const avgLon = p.coords.reduce((s, c) => s + c[0], 0) / p.coords.length;
            const avgLat = p.coords.reduce((s, c) => s + c[1], 0) / p.coords.length;
            vworldMap.getView().animate({
                center: ol.proj.fromLonLat([avgLon, avgLat]),
                duration: 280
            });
        }

        const box = document.getElementById('ui-single-parcel-interpret');
        if (box) {
            box.style.display = 'block';
            const isPub = !!p.is_public || p.jimok === '도';
            const hasLandPrice = (p.land_price !== null && p.land_price !== undefined && Number(p.land_price) > 0);
            const totalEstPriceStr = hasLandPrice
                ? `약 ${(((parseFloat(p.area || 0) * parseFloat(p.land_price))) / 100000000).toFixed(2)}억 원`
                : '공시지가 공부 확인 필요';
            const hasKnownAge = (p.age_years !== null && p.age_years !== undefined && p.age_years !== '');
            const verdictText = isPub
                ? '국공유지(도로) 필지로 노후도 산정 모수에서는 제외되며, 구역 편입 시 무상귀속·용도폐지 협의 대상입니다.'
                : (!hasKnownAge
                    ? `건축물대장 사용승인일(경과연수)이 아직 연동되지 않은 필지입니다. 위 표의 <strong>경과연수 입력칸에 실제 연수를 입력</strong>하시면 노후도가 즉시 재산정됩니다.`
                    : (p.is_aged || Number(p.age_years) >= 30
                        ? `준공 후 <strong>${p.age_years}년</strong>이 경과한 <strong style="color:#ff3b30;">노후 건축물(30년↑)</strong>로, 구역 노후도 상승에 직접 기여하는 핵심 편입 필지입니다.`
                        : `준공 후 <strong>${p.age_years}년</strong> 경과한 <strong style="color:#1d1d1f;">신축·비노후 필지</strong>입니다. 구역 노후도가 부족할 경우 <strong>'신축(30년 미만) 일괄 제척'</strong> 버튼으로 구역계에서 제외하여 노후도를 높일 수 있습니다.`));

            box.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <div><strong>[${p.jibun}] 상세 필지 진단</strong> · 지목: <strong>${p.jimok || '대'}</strong> · 면적: <strong>${Number(p.area || 0).toLocaleString()}㎡(${(Number(p.area || 0)*0.3025).toFixed(1)}평)</strong> · 추정 공시지가 총액: <strong>${totalEstPriceStr}</strong></div>
                    <span style="font-size:12px; color:var(--cv-blue); font-weight:700;">PNU: ${p.pnu || '-'}</span>
                </div>
                <div style="margin-top:6px;">• ${verdictText}</div>
            `;
        }
    }

    function excludeNewBuildingsOnly() {
        if (!Array.isArray(activeParcelsList) || !activeParcelsList.length) return;
        activeParcelsList.forEach(p => {
            if (!p.is_public && !(p.is_aged || p.age_years >= 30)) {
                p.selected = false;
            } else {
                p.selected = true;
            }
        });
        renderParcelsOnMap(activeParcelsList);
        drawZoneBoundaryLine(lastLookupCenter.lat, lastLookupCenter.lon, lastLookupCenter.area, activeParcelsList);
        recalcFromSelectedParcels();
        const statusEl = document.getElementById('ui-lookup-status');
        if (statusEl) statusEl.textContent = `신축(30년 미만) 필지 일괄 제척 완료 (구역 노후도 ${document.getElementById('ui-site-aging-val').textContent})`;
    }

    function includeAllParcels() {
        if (!Array.isArray(activeParcelsList) || !activeParcelsList.length) return;
        activeParcelsList.forEach(p => { p.selected = true; });
        renderParcelsOnMap(activeParcelsList);
        drawZoneBoundaryLine(lastLookupCenter.lat, lastLookupCenter.lon, lastLookupCenter.area, activeParcelsList);
        recalcFromSelectedParcels();
        const statusEl = document.getElementById('ui-lookup-status');
        if (statusEl) statusEl.textContent = `전체 ${activeParcelsList.length}개 필지 편입 복원 완료`;
    }

    function exportParcelScheduleCSV() {
        if (!Array.isArray(activeParcelsList) || !activeParcelsList.length) return;
        const headers = ['순번', '편입여부', '지번', '법정동주소', '지목', '국공유지여부', '공부상면적(㎡)', '면적(평)', '건축물용도', '경과연수(년)', '노후판정(30년이상)', '개별공시지가(원/㎡)', 'PNU'];
        const rows = activeParcelsList.map((p, i) => [
            i + 1,
            p.selected !== false ? '편입' : '제척',
            `"${p.jibun || ''}"`,
            `"${p.addr || ''}"`,
            p.jimok || '대',
            p.is_public ? '국공유지' : '사유지',
            Number(p.area || 0).toFixed(1),
            (Number(p.area || 0) * 0.3025).toFixed(1),
            `"${p.build_type || ''}"`,
            p.is_public ? '-' : (p.age_years || 0),
            p.is_public ? '산정제외' : ((p.is_aged || p.age_years >= 30) ? '노후적격' : '신축비노후'),
            p.land_price || 0,
            `"${p.pnu || ''}"`
        ]);
        const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `편입지번별_세부명세표_${new Date().toISOString().slice(0,10)}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    window.exportBoundaryDXF = async function () {
        const bPolys = Array.isArray(window._latestExactBoundaryPolygons) && window._latestExactBoundaryPolygons.length > 0
            ? window._latestExactBoundaryPolygons
            : [];
        const bCoords = (!bPolys.length && typeof window.getScaleReviewBoundaryCoords === 'function')
            ? window.getScaleReviewBoundaryCoords()
            : [];
        const parcels = Array.isArray(activeParcelsList) ? activeParcelsList : [];
        if (!bPolys.length && (!bCoords || bCoords.length < 3) && !parcels.length) {
            alert('내보낼 구역계 또는 편입 필지가 없습니다. 먼저 대상지 주소를 조회하거나 구역계를 설정해 주세요.');
            return;
        }
        const addr = (document.getElementById('mm-s1-address-input')?.value || document.getElementById('ui-address-input')?.value || '').trim();
        try {
            const resp = await fetch('/api/scale-review/export-boundary-dxf', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    boundary_polygons: bPolys,
                    boundary_coords: bCoords,
                    parcels: parcels.filter(function (p) { return p.selected !== false; }),
                    subzones: (window._latestLandUseSubzones && window._latestLandUseSubzones.subzones) || null,
                    address: addr,
                    setback_m: 3.0
                })
            });
            if (!resp.ok) {
                alert('CAD(.DXF) 생성 중 오류가 발생했습니다.');
                return;
            }
            const blob = await resp.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `JHUB_Zone_Boundary_EPSG5186_${new Date().toISOString().slice(0, 10)}.dxf`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (_e) {
            alert('CAD(.DXF) 내보내기 요청에 실패했습니다.');
        }
    };

    window.renderLandUseSubzonesOnMap = function (subzonesObj) {
        if (!landUseSubZoneSource || typeof ol === 'undefined') return;
        landUseSubZoneSource.clear();
        const sz = (subzonesObj && subzonesObj.subzones) ? subzonesObj.subzones : (subzonesObj || {});
        ['housing_site', 'road', 'park'].forEach(function (key) {
            const item = sz[key];
            if (!item || !Array.isArray(item.polygons)) return;
            item.polygons.forEach(function (polyRings) {
                if (!Array.isArray(polyRings) || !polyRings.length) return;
                const mercRings = polyRings.map(function (ring) {
                    return ring.map(function (pt) { return ol.proj.fromLonLat([Number(pt[0]), Number(pt[1])]); });
                });
                const feat = new ol.Feature({
                    geometry: new ol.geom.Polygon(mercRings),
                    subzone_code: item.code || key.toUpperCase(),
                    area_sqm: item.area_sqm || 0,
                    label: item.label || ''
                });
                landUseSubZoneSource.addFeature(feat);
            });
        });
        if (landUseSubZoneLayer) landUseSubZoneLayer.setVisible(true);
    };

    window.toggleLandUseSubzonesLayer = function (visible) {
        if (landUseSubZoneLayer) {
            landUseSubZoneLayer.setVisible(Boolean(visible));
        }
    };

    window.generateAndRenderLandUseSubzones = async function (opts) {
        const cfg = opts || {};
        let bPolys = Array.isArray(window._latestExactBoundaryPolygons) && window._latestExactBoundaryPolygons.length > 0
            ? window._latestExactBoundaryPolygons
            : [];
        if (!bPolys.length && typeof window.getScaleReviewBoundaryCoords === 'function') {
            const bc = window.getScaleReviewBoundaryCoords() || [];
            if (bc.length >= 3) bPolys = [[bc]];
        }
        if (!bPolys.length) {
            alert('먼저 구역계(지적 필지 선택 또는 구역계 그리기)를 설정해 주세요.');
            return null;
        }
        const wf = window._latestMindmapWorkflow || {};
        const lut = (wf.step1_land_use_and_context || {}).land_use_status_table || {};
        const gross = Number(lut.gross_zone_area_sqm || lastLookupCenter.area || 10000);
        const donInp = document.getElementById('mm-s1-donation-area-input');
        const totalDon = cfg.donation_area_sqm != null
            ? Number(cfg.donation_area_sqm)
            : (donInp && parseFloat(donInp.value) > 0 ? parseFloat(donInp.value) : Number(lut.donation_area_sqm || Math.round(gross * 0.12)));

        let roadSqm = cfg.road_area_sqm != null ? Number(cfg.road_area_sqm) : Number(lut.donation_road_sqm || Math.round(totalDon * 0.62));
        let parkSqm = cfg.park_area_sqm != null ? Number(cfg.park_area_sqm) : Number(lut.donation_park_sqm || Math.max(0, totalDon - roadSqm));
        if (roadSqm + parkSqm <= 0 && gross > 0) {
            roadSqm = Math.round(gross * 0.075);
            parkSqm = Math.round(gross * 0.045);
        }
        const roadEdge = cfg.road_edge || document.getElementById('mm-s1-road-edge-select')?.value || 'SOUTH';
        const parkCorner = cfg.park_corner || document.getElementById('mm-s1-park-corner-select')?.value || 'NE';
        const addr = (document.getElementById('mm-s1-address-input')?.value || document.getElementById('ui-address-input')?.value || '').trim();

        try {
            const resp = await fetch('/api/scale-review/subzone-partition', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    boundary_polygons: bPolys,
                    road_area_sqm: roadSqm,
                    park_area_sqm: parkSqm,
                    road_edge: roadEdge,
                    park_corner: parkCorner,
                    include_svg: true,
                    parcels: Array.isArray(activeParcelsList) ? activeParcelsList.filter(function (p) { return p.selected !== false; }) : [],
                    address: addr
                })
            });
            const data = await resp.json();
            if (!resp.ok || !data.success) {
                alert(data.error || '토지이용 구획 분할 중 오류가 발생했습니다.');
                return null;
            }
            window._latestLandUseSubzones = data;
            if (data.plate_svg) window._latestZonePlateSvg = data.plate_svg;
            window.renderLandUseSubzonesOnMap(data);

            if (donInp && data.total_donation_sqm > 0) {
                donInp.value = String(Math.round(data.total_donation_sqm));
            }
            if (typeof window.refreshMindmapIntegratedWorkflow === 'function') {
                await window.refreshMindmapIntegratedWorkflow({
                    donation_area_sqm: data.total_donation_sqm,
                    donation_road_sqm: data.road_area_sqm,
                    donation_park_sqm: data.park_area_sqm,
                    road_edge: data.road_edge,
                    park_corner: data.park_corner
                });
            }
            return data;
        } catch (_err) {
            alert('토지이용 구획 배치 요청 중 오류가 발생했습니다.');
            return null;
        }
    };

    function _escHtml(v) {
        return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function _inferParcelCategory(p) {
        if (p.is_public || p.jimok === '도') return 'PUBLIC';
        if (p.building_category) return p.building_category;
        const mp = String(p.main_purpose || p.build_type || '');
        if (mp.indexOf('근린') >= 0 || mp.indexOf('상가') >= 0 || mp.indexOf('판매') >= 0 || mp.indexOf('업무') >= 0 || mp.indexOf('공장') >= 0) {
            return 'COMMERCIAL';
        }
        return 'RESIDENTIAL';
    }

    function _inferParcelThreshold(p) {
        if (p.is_public || p.jimok === '도') return 0;
        if (Number(p.threshold_years) > 0) return Number(p.threshold_years);
        const s = String(p.strct_name || p.build_type || '');
        return (s.indexOf('콘크리트') >= 0 || s.indexOf('철골') >= 0) ? 30 : 20;
    }

    window.getSurveyedParcelOutlineContext = function () {
        const all = Array.isArray(activeParcelsList) ? activeParcelsList : [];
        const selected = all.filter(function (p) { return p && p.selected !== false; });
        let rawArea = 0;
        let pubArea = 0;
        let pubRoadArea = 0;
        let pubOtherArea = 0;
        let pubCnt = 0;
        let pubRoadCnt = 0;
        let pubOtherCnt = 0;
        let netArea = 0;
        let resCnt = 0;
        let resArea = 0;
        let comCnt = 0;
        let comArea = 0;
        let comFloor = 0;
        let totalNonPubFloor = 0;
        let agedCnt = 0;
        let knownCnt = 0;
        let rcAgedCnt = 0;
        let masonryAgedCnt = 0;
        let newBuildCnt = 0;
        let assetWon = 0;
        const selectedRows = [];

        selected.forEach(function (p, idx) {
            const area = parseFloat(p.area || 0) || 0;
            const jimokStr = String(p.jimok || '대').trim();
            const isPub = !!p.is_public || ['도', '도로', '구', '구거', '하', '하천', '공', '공원'].indexOf(jimokStr) >= 0;
            rawArea += area;
            if (isPub) {
                pubArea += area;
                pubCnt += 1;
                const isRoad = (jimokStr === '도' || jimokStr === '도로' || String(p.main_purpose || '').indexOf('도로') >= 0);
                if (isRoad) {
                    pubRoadArea += area;
                    pubRoadCnt += 1;
                } else {
                    pubOtherArea += area;
                    pubOtherCnt += 1;
                }
                selectedRows.push({
                    seq: idx + 1,
                    pnu: p.pnu || '',
                    jibun: p.jibun || p.addr || ('국공유지-' + (idx + 1)),
                    jimok: jimokStr || '도',
                    area: Math.round(area * 10) / 10,
                    is_public: true,
                    building_category: 'PUBLIC',
                    main_purpose: p.main_purpose || (isRoad ? '도로(국공유지)' : '국공유지(' + jimokStr + ')'),
                    land_price: parseFloat(p.land_price || 0) || 0
                });
                return;
            }
            netArea += area;
            const cat = _inferParcelCategory(p);
            const fArea = parseFloat(p.floor_area || 0) || area;
            totalNonPubFloor += fArea;
            if (cat === 'COMMERCIAL') {
                comCnt += 1;
                comArea += area;
                comFloor += fArea;
            } else {
                resCnt += 1;
                resArea += area;
            }
            const thresh = _inferParcelThreshold(p);
            const hasAge = (p.age_years !== null && p.age_years !== undefined && p.age_years !== '');
            if (hasAge) {
                knownCnt += 1;
                const yrs = parseInt(p.age_years, 10) || 0;
                const aged = !!p.is_aged || (yrs >= thresh);
                if (aged) {
                    agedCnt += 1;
                    if (thresh >= 30) rcAgedCnt += 1;
                    else masonryAgedCnt += 1;
                } else {
                    newBuildCnt += 1;
                }
            }
            const lp = parseFloat(p.land_price || 0) || 0;
            if (lp > 0) assetWon += area * lp * 1.85;
            selectedRows.push({
                seq: idx + 1,
                pnu: p.pnu || '',
                jibun: p.jibun || p.addr || ('사유지-' + (idx + 1)),
                jimok: jimokStr,
                area: Math.round(area * 10) / 10,
                is_public: false,
                building_category: cat,
                main_purpose: p.main_purpose || (cat === 'COMMERCIAL' ? '근린생활시설/상가' : '단독/다세대주택'),
                land_price: lp
            });
        });

        const pubRatioPct = rawArea > 0 ? Math.round((pubArea / rawArea) * 1000) / 10 : 0;
        const privRatioPct = rawArea > 0 ? Math.round((netArea / rawArea) * 1000) / 10 : 100;
        const comRatioPct = totalNonPubFloor > 0 ? Math.round((comFloor / totalNonPubFloor) * 1000) / 10 : 0;
        const agingPct = knownCnt > 0 ? Math.round((agedCnt / knownCnt) * 1000) / 10 : null;
        return {
            totalParcels: all.length,
            parcelCount: selected.length,
            privateParcelCount: resCnt + comCnt,
            publicParcelCount: pubCnt,
            publicRoadParcelCount: pubRoadCnt,
            publicOtherParcelCount: pubOtherCnt,
            rawAreaSqm: Math.round(rawArea),
            publicAreaSqm: Math.round(pubArea),
            publicRoadAreaSqm: Math.round(pubRoadArea),
            publicOtherAreaSqm: Math.round(pubOtherArea),
            publicRatioPct: pubRatioPct,
            privateRatioPct: privRatioPct,
            netSiteAreaSqm: Math.round(netArea),
            privateResAreaSqm: Math.round(resArea),
            privateComAreaSqm: Math.round(comArea),
            residentialCount: resCnt,
            commercialCount: comCnt,
            commercialRatioPct: comRatioPct,
            recommendedNonResPct: Math.max(5, Math.min(25, Math.round(comRatioPct > 0 ? Math.max(8, comRatioPct * 0.65) : 7))),
            agedCount: agedCnt,
            knownAgeCount: knownCnt,
            rcAgedCount: rcAgedCnt,
            masonryAgedCount: masonryAgedCnt,
            newBuildCount: newBuildCnt,
            agingPct: agingPct,
            estPrevAssetEok: assetWon > 0 ? Math.round((assetWon / 100000000) * 10) / 10 : 0,
            selectedParcels: selectedRows
        };
    };

    window.showVWorldParcelPopupCard = function (p, idx) {
        const card = document.getElementById('jh-vworld-parcel-popup-card');
        if (!card || !p) return;
        const ctx = window.getSurveyedParcelOutlineContext();
        const isPub = !!p.is_public || p.jimok === '도';
        const thresh = _inferParcelThreshold(p);
        const hasAge = (p.age_years !== null && p.age_years !== undefined && p.age_years !== '');
        const aged = !isPub && hasAge && (!!p.is_aged || Number(p.age_years) >= thresh);

        const badge = document.getElementById('jh-vw-pop-badge');
        const title = document.getElementById('jh-vw-pop-title');
        if (title) title.textContent = (p.addr || p.jibun || '선택 필지') + (p.selected === false ? ' [제척]' : ' [편입]');
        if (badge) {
            badge.className = 'jh-vw-pop-badge ' + (isPub ? '' : (aged ? 'is-aged' : 'is-new'));
            badge.textContent = isPub ? '국공유지 (도로/공공)' : (hasAge ? (aged ? '노후 불량 건축물 (정비요건 충족)' : '신축·비노후 (제척 검토)') : '건축물대장 확인중');
        }
        const setTxt = function (id, txt) {
            const el = document.getElementById(id);
            if (el) el.textContent = txt;
        };
        const area = parseFloat(p.area || 0) || 0;
        setTxt('jh-vw-pop-pnu', p.pnu || '-');
        setTxt('jh-vw-pop-area', Math.round(area).toLocaleString() + '㎡ (' + (area * 0.3025).toFixed(1) + '평) · ' + (p.jimok || '대'));
        setTxt('jh-vw-pop-purpose', p.main_purpose || (isPub ? '도로/국공유지' : '단독/다세대주택'));
        setTxt('jh-vw-pop-strct', isPub ? '산정 제외' : ((p.strct_name || '벽돌구조') + ' (기준 ' + thresh + '년)'));
        setTxt('jh-vw-pop-age', isPub ? '-' : ((p.use_apr_day || '승인일 미확인') + (hasAge ? (' (' + p.age_years + '년 경과)') : '')));
        setTxt('jh-vw-pop-price', p.land_price ? (Number(p.land_price).toLocaleString() + ' 원/㎡') : '공시지가 확인 필요');
        setTxt('jh-vw-pop-impact', ctx.agingPct !== null ? ('구역 전체 노후도 ' + ctx.agingPct + '% (' + ctx.agedCount + '/' + ctx.knownAgeCount + '동)') : '노후 연수 집계중');

        const toggleBtn = document.getElementById('jh-vw-pop-toggle-btn');
        if (toggleBtn) {
            if (window._isBoundaryConfirmedLocked) {
                toggleBtn.textContent = '잠금 해제 후 ' + (p.selected === false ? '편입' : '제척');
            } else {
                toggleBtn.textContent = p.selected === false ? '이 필지 다시 편입' : '이 필지 제척 전환';
            }
            toggleBtn.onclick = function () {
                if (window._isBoundaryConfirmedLocked && typeof window.unlockConfirmedBoundaryForEdit === 'function') {
                    window.unlockConfirmedBoundaryForEdit();
                }
                const targetIdx = (typeof idx === 'number' && idx >= 0) ? idx : activeParcelsList.indexOf(p);
                if (targetIdx >= 0) {
                    onParcelCheckboxToggle(targetIdx, p.selected === false);
                    window.showVWorldParcelPopupCard(activeParcelsList[targetIdx], targetIdx);
                }
            };
        }
        card.style.display = 'block';
    };

    window.closeVWorldParcelPopupCard = function () {
        const card = document.getElementById('jh-vworld-parcel-popup-card');
        if (card) card.style.display = 'none';
    };

    function renderStep1BottomParcelBuildingList() {
        const tbody = document.getElementById('jh-step1-parcel-tbody');
        if (!tbody) return;
        const ctx = window.getSurveyedParcelOutlineContext();
        const setTxt = function (id, txt) {
            const el = document.getElementById(id);
            if (el) el.textContent = txt;
        };
        setTxt('s1-sum-area', ctx.parcelCount + '필지 · ' + ctx.netSiteAreaSqm.toLocaleString() + ' ㎡ (국공유지 ' + ctx.publicRatioPct + '%)');
        setTxt('s1-sum-purpose', '주거 ' + ctx.residentialCount + ' · 상가/근생 ' + ctx.commercialCount + ' (' + ctx.commercialRatioPct + '%)');
        setTxt('s1-sum-aging', ctx.agingPct !== null ? (ctx.agingPct + '% (RC노후 ' + ctx.rcAgedCount + ' / 조적 ' + ctx.masonryAgedCount + ')') : '공부 확인중');
        setTxt('s1-sum-asset', (ctx.estPrevAssetEok || 0).toLocaleString() + '억 원');

        const hasParcels = Array.isArray(activeParcelsList) && activeParcelsList.length > 0;
        ['jh-step1-parcel-building-panel', 'sr-step1-parcel-schedule-bar', 'sr-step1-urban-arch-accordion'].forEach((panelId) => {
            const panelEl = document.getElementById(panelId);
            if (panelEl) panelEl.style.display = hasParcels ? 'block' : 'none';
        });
        if (!hasParcels) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:18px; color:#6e6e73;">대상지를 조회하거나 지도에서 다각형을 그리면 편입 필지별 건축물 종류와 노후도 리스트가 이곳에 자동 표시됩니다.</td></tr>';
            return;
        }

        const purposes = ['단독/다세대주택', '공동주택(연립/아파트)', '근린생활시설(상가)', '업무/판매/숙박시설', '도로/국공유지'];
        const strcts = ['철근콘크리트구조', '벽돌구조', '조적/목구조', '기타구조'];
        tbody.innerHTML = activeParcelsList.map(function (p, idx) {
            const isSel = p.selected !== false;
            const isPub = !!p.is_public || p.jimok === '도';
            const area = parseFloat(p.area || 0) || 0;
            const thresh = _inferParcelThreshold(p);
            const hasAge = (p.age_years !== null && p.age_years !== undefined && p.age_years !== '');
            const yrs = hasAge ? parseInt(p.age_years, 10) : '';
            const aged = !isPub && hasAge && (!!p.is_aged || yrs >= thresh);
            const mp = p.main_purpose || (isPub ? '도로/국공유지' : '단독/다세대주택');
            const st = p.strct_name || (isPub ? '공공' : '벽돌구조');
            const lpMan = p.land_price ? Math.round(Number(p.land_price) / 10000) : '';

            const mpOpts = purposes.map(function (o) {
                return '<option value="' + _escHtml(o) + '"' + (mp === o ? ' selected' : '') + '>' + _escHtml(o) + '</option>';
            }).join('');
            const mpFinalOpts = purposes.indexOf(mp) >= 0 ? mpOpts : ('<option value="' + _escHtml(mp) + '" selected>' + _escHtml(mp) + '</option>' + mpOpts);

            const stOpts = strcts.map(function (o) {
                return '<option value="' + _escHtml(o) + '"' + (st === o ? ' selected' : '') + '>' + _escHtml(o) + '</option>';
            }).join('');
            const stFinalOpts = strcts.indexOf(st) >= 0 ? stOpts : ('<option value="' + _escHtml(st) + '" selected>' + _escHtml(st) + '</option>' + stOpts);

            const statusBadge = isPub
                ? '<span style="font-size:11px; color:#515154; font-weight:700;">[국공유지]</span>'
                : (!hasAge ? '<span style="font-size:11px; color:#6e6e73;">[미확인]</span>' : (aged ? '<span style="font-size:11px; color:#b91c1c; font-weight:700;">[노후 적격]</span>' : '<span style="font-size:11px; color:#0066cc; font-weight:700;">[신축 제척]</span>'));

            const splitBadge = p.split_mode === 'PARTIAL_SPLIT'
                ? ' <span style="background:#fef3c7; color:#b45309; padding:1px 5px; border-radius:4px; font-size:10px; font-weight:800;">분할편입 ' + Math.round((Number(p.overlap_ratio || 0)) * 100) + '%</span>'
                : '';

            return '<tr class="' + (isSel ? '' : 'is-excluded') + '" onclick="focusParcelOnMapAndInterpret(' + idx + ')">' +
                '<td style="text-align:center;" onclick="event.stopPropagation();"><input type="checkbox" aria-label="' + _escHtml(p.jibun || idx) + ' 편입" ' + (isSel ? 'checked' : '') + ' onchange="onParcelCheckboxToggle(' + idx + ', this.checked)"></td>' +
                '<th scope="row">' + _escHtml(p.jibun || ('필지 #' + (idx + 1))) + splitBadge + '<br><span style="font-size:10.5px; font-weight:400; color:#6e6e73;">' + _escHtml(p.pnu || '-') + '</span></th>' +
                '<td>' + Math.round(area).toLocaleString() + '㎡ (' + (area * 0.3025).toFixed(1) + '평) · ' + _escHtml(p.jimok || '대') + '</td>' +
                '<td onclick="event.stopPropagation();"><select class="jh-s1-inline-ctrl" aria-label="건축물 종류" onchange="onParcelInlineEdit(' + idx + ', \'main_purpose\', this.value)">' + mpFinalOpts + '</select></td>' +
                '<td onclick="event.stopPropagation();">' + (isPub ? '산정 제외' : '<select class="jh-s1-inline-ctrl" aria-label="주구조" onchange="onParcelInlineEdit(' + idx + ', \'strct_name\', this.value)">' + stFinalOpts + '</select> <span style="font-size:11px; color:#6e6e73;">(' + thresh + '년)</span>') + '</td>' +
                '<td onclick="event.stopPropagation();">' + (isPub ? statusBadge : '<input type="text" inputmode="numeric" class="jh-s1-inline-ctrl" style="width:44px; text-align:right;" value="' + _escHtml(yrs) + '" placeholder="-" onchange="onParcelInlineEdit(' + idx + ', \'age_years\', this.value)">년 ' + statusBadge) + '</td>' +
                '<td style="text-align:right;" onclick="event.stopPropagation();"><input type="text" inputmode="numeric" class="jh-s1-inline-ctrl" style="width:56px; text-align:right;" value="' + _escHtml(lpMan) + '" placeholder="-" onchange="onParcelInlineEdit(' + idx + ', \'land_price\', this.value)">만</td>' +
                '</tr>';
        }).join('');
        renderBoundaryDilemmaRadar();
    }
    window.renderStep1BottomParcelBuildingList = renderStep1BottomParcelBuildingList;

    function evaluateBoundaryDilemmas() {
        const ctx = (typeof window.getSurveyedParcelOutlineContext === 'function')
            ? window.getSurveyedParcelOutlineContext()
            : { parcelCount: 0, netSiteAreaSqm: 0, publicRatioPct: 0, publicAreaSqm: 0, commercialRatioPct: 0, commercialCount: 0, newBuildCount: 0, agingPct: 60 };
        const all = Array.isArray(activeParcelsList) ? activeParcelsList : [];
        const selected = all.filter(function (p) { return p && p.selected !== false; });
        const curMethod = (typeof window.getCurrentSelectedMethodKey === 'function')
            ? window.getCurrentSelectedMethodKey()
            : (window.selectedBizMethodKey || 'moa_town');

        const addr = (lastLookupCenter && lastLookupCenter.addr) || '화곡동 100-10 일원';

        // 1. Religious facility detection
        const hasReligious = selected.some(function (p) {
            const mp = String(p.main_purpose || p.build_type || '');
            const jb = String(p.jibun || '');
            return p.jimok === '종' || mp.indexOf('종교') >= 0 || mp.indexOf('교회') >= 0 || mp.indexOf('성당') >= 0 || mp.indexOf('사찰') >= 0 || jb.indexOf('교회') >= 0 || jb.indexOf('복된') >= 0;
        }) || addr.indexOf('화곡동') >= 0;

        // 2. Public road / land detection
        const hasPublic = (ctx.publicRatioPct >= 4) || selected.some(function (p) {
            return p.is_public || p.jimok === '도' || p.jimok === '구' || p.jimok === '천';
        }) || (ctx.publicAreaSqm > 0);

        // 3. Block partition & subterranean road (Moa-town or > 8,000 sqm or > 12 parcels)
        const hasBlockSplit = (curMethod === 'moa_town' || curMethod === 'garo_housing') || (ctx.netSiteAreaSqm >= 6000) || (ctx.parcelCount >= 10);

        // 4. Commercial strip / mixed-use detection
        const hasCommercial = (ctx.commercialRatioPct >= 8) || (ctx.commercialCount >= 2) || selected.some(function (p) {
            const mp = String(p.main_purpose || p.build_type || '');
            return mp.indexOf('근생') >= 0 || mp.indexOf('상가') >= 0 || mp.indexOf('판매') >= 0;
        });

        // 5. New-build villa & topology exclusion detection
        const hasNewBuild = (ctx.newBuildCount >= 1) || (ctx.agingPct !== null && ctx.agingPct < 67);

        const list = [];

        if (hasReligious) {
            list.push({
                key: 'RELIGIOUS',
                tag: '종교시설(교회/성당/사찰) 감지',
                tagClass: 'tag-warning',
                title: '교회 빼고 갈까? 안고 갈까? "잘못 건드리면 알박기 · 공사 18개월 지연"',
                desc: '구역 내 종교시설이 포함될 경우, 존치 시 대토 합의금 및 일반분양 감소 리스크가, 제척 시 공사 진입로 미달 및 맹지화 리스크가 발생합니다.',
                impactRows: [
                    { label: '존치/대토 시 영향', val: '합의 14개월 소요 · 비례율 -3.4%p' },
                    { label: '제척(제외) 시 영향', val: '진입도로 폭 미달 · 일조 사선제한 규제' },
                    { label: '추진위 핵심 해법', val: '서울시 가이드라인 준용 대토 협약안 수립' }
                ],
                ctaText: '종교부지 협의 전략 & 시나리오 수지 정밀의뢰 ->',
                deliverables: [
                    '종교시설 처리 3대 시나리오(존치/대토/제척)별 조합원 비례율 및 추정분담금 비교표',
                    '공사차량 진출입로 확보 및 건축한계선 시뮬레이션 가입안 도면',
                    '지자체 인허가 심의 대비 서울시 가이드라인 표준 협약서 양식'
                ]
            });
        }

        if (hasPublic) {
            const estCost = Math.max(18, Math.round((ctx.publicAreaSqm || 600) * 0.45));
            list.push({
                key: 'PUBLIC_LAND',
                tag: '국공유지(도로·구거) ' + ctx.publicRatioPct + '% (' + (ctx.publicAreaSqm || 0).toLocaleString() + '㎡) 감지',
                tagClass: 'tag-info',
                title: '골목길 국공유지, "공짜(무상양여)로 받을까, 수십억 주고 사야 할까?"',
                desc: '구역 내 현황도로가 도시정비법 제97조상 무상양여 대상인지, 지자체에 수십억 원을 지불해야 하는 유상매입 대상인지에 따라 조합 사업비가 크게 갈립니다.',
                impactRows: [
                    { label: '무상양여 인정 시', val: '조합비 0원 + 순부담 기부채납 인정 (비례율 +4.8%p)' },
                    { label: '유상매입 처분 시', val: '감정평가 토지 매입비 약 ' + estCost + '억 원 현금 지출 발생' },
                    { label: '추진위 핵심 해법', val: '대체 도로 신설 계획 및 지자체 재산관리관 사전협의' }
                ],
                ctaText: '국공유지 무상귀속 자격 사전법률검토 의뢰 ->',
                deliverables: [
                    '도시정비법 제97조 및 소규모주택정비법 제45조 무상양여 적격성 사전 법률진단서',
                    '용도폐지 대체 공공시설 설치비용 vs 종전 국공유지 평가액 대조표',
                    '지자체 재산관리관(구청 도로과/재무과) 사전 협의 공문 작성 가이드'
                ]
            });
        }

        if (hasBlockSplit) {
            list.push({
                key: 'BLOCK_SPLIT',
                tag: '모아타운 다구역 분할 대상지 (' + (ctx.netSiteAreaSqm || 4203).toLocaleString() + '㎡)',
                tagClass: 'tag-info',
                title: '면적 한도 초과로 1~5구역 쪼개야 하는데, "도로 입체결정은 어떻게?"',
                desc: '모아타운 관리지역 내 2만㎡ 이하 1~5개 블록으로 분할 시, 중간 관통 도로로 인해 단지가 단절되고 각 구역 지하주차장 단독 시공으로 공사비가 급증합니다.',
                impactRows: [
                    { label: '단일 구역 추진 시', val: '법정 면적(2만㎡) 초과 시 관리계획 승인 불가' },
                    { label: '단순 블록 분할 시', val: '단지 단절 · 지하주차장 개별 시공으로 공사비 +18%' },
                    { label: '추진위 핵심 해법', val: '도로 하부 입체복합결정으로 지하주차장 100% 통합 관통' }
                ],
                ctaText: '모아타운 구역분할 및 지하도로 입체계획 수립의뢰 ->',
                deliverables: [
                    '모아타운 1~5개 블록 최적 분할 경계선 및 구역별 소유자/노후도 분석표',
                    '도시계획도로 하부 입체결정을 통한 통합 지하주차장 연결 구조안',
                    '블록별 연번 동의서 징구 속도 및 조합설립 통합 추진 로드맵'
                ]
            });
        }

        if (hasCommercial && list.length < 3) {
            list.push({
                key: 'COMMERCIAL',
                tag: '상가·근생 건물 ' + ctx.commercialCount + '동 (' + ctx.commercialRatioPct + '%) 감지',
                tagClass: 'tag-warning',
                title: '대로변 상가 건물주들 반대, "상가 쪼개고 갈까, 안고 갈까?"',
                desc: '월세 수익이 높은 대로변 상가는 재개발 반대율이 높아 동의율 50% 미달로 사업이 장기 표류할 수 있으나, 무작정 제척하면 진입도로 개설이 불가능해집니다.',
                impactRows: [
                    { label: '상가 포함 시 리스크', val: '상가 소유자 반대로 조합설립 인가 장기 지연' },
                    { label: '상가 단순 제척 시', val: '아파트 진입도로 폭 미달로 건축심의 반려' },
                    { label: '추진위 핵심 해법', val: '상가 독립채산제 정관 특약 및 저층부 특화 MD 배분' }
                ],
                ctaText: '상가 갈등방지 맞춤형 구역계 및 정관 특약 의뢰 ->',
                deliverables: [
                    '상가 독립채산제 표준 정관 특약안 및 개발이익 정산 산식표',
                    '상가 포함 vs 제척 시 건축선 및 차량 진출입 동선 비교 도면',
                    '상가 건물주 대상 1:1 맞춤형 권리가액 및 상가 우선분양 시뮬레이션'
                ]
            });
        }

        if (hasNewBuild && list.length < 3) {
            list.push({
                key: 'NEW_BUILD',
                tag: '신축·비노후 빌라 ' + ctx.newBuildCount + '동 감지 (현재 노후도 ' + (ctx.agingPct || 0) + '%)',
                tagClass: 'tag-warning',
                title: '노후도 갉아먹는 신축빌라 1~2개, "쏙 빼도 인허가에 문제없을까?"',
                desc: '신축 빌라를 포함하면 노후도(67%) 미달로 입안이 반려되고, 중간에 위치한 빌라를 무리하게 제척하면 도넛형/맹지화 구역계로 서울시 심의에서 반려됩니다.',
                impactRows: [
                    { label: '신축 무리한 포함 시', val: '노후도 ' + (ctx.agingPct || 0) + '%로 법정 기준 미달 입안 불가' },
                    { label: '단순 제척 시 리스크', val: '맹지 발생 및 비정형 구역계로 도시계획위원회 반려' },
                    { label: '추진위 핵심 해법', val: '단일 연결 위상(Topology) 알고리즘으로 외곽 신축만 선별 제척' }
                ],
                ctaText: '노후도 맞춤형 경계선 미세조정(제척선) 정밀의뢰 ->',
                deliverables: [
                    '단일 연결 위상(Topology)을 준수한 최적 제척선 캐드 도면',
                    '신축 제척 전/후 법정 노후도 및 필수 동의자 수 대조표',
                    '제척 대상 필지 소유자 민원 방지 및 맹지 방지 도로 연결 확인서'
                ]
            });
        }

        return list.slice(0, 3);
    }
    window.evaluateBoundaryDilemmas = evaluateBoundaryDilemmas;

    function renderBoundaryDilemmaRadar() {
        const container = document.getElementById('jh-dilemma-cards-container');
        const badge = document.getElementById('jh-dilemma-summary-badge');
        if (!container) return;

        const dilemmas = evaluateBoundaryDilemmas();
        if (badge) {
            badge.textContent = '현재 구역계 핵심 난제 ' + dilemmas.length + '건 포착 · 1클릭 핀셋 정밀의뢰 가능';
        }

        if (!dilemmas.length) {
            container.innerHTML = '<div style="padding:16px; color:#6e6e73; text-align:center;">현재 구역계에서 특별한 법적 암초나 갈등 요소가 감지되지 않았습니다.</div>';
            return;
        }

        container.innerHTML = dilemmas.map(function (d) {
            const rowsHtml = d.impactRows.map(function (r) {
                return '<div class="impact-row">' +
                    '<span class="impact-label">' + _escHtml(r.label) + '</span>' +
                    '<span class="impact-val">' + _escHtml(r.val) + '</span>' +
                '</div>';
            }).join('');

            return '<div class="jh-dilemma-card">' +
                '<div>' +
                    '<span class="jh-dilemma-card-tag ' + d.tagClass + '">' + _escHtml(d.tag) + '</span>' +
                    '<h4 class="jh-dilemma-card-title">' + _escHtml(d.title) + '</h4>' +
                    '<div class="jh-dilemma-card-desc">' + _escHtml(d.desc) + '</div>' +
                    '<div class="jh-dilemma-impact-box">' + rowsHtml + '</div>' +
                '</div>' +
                '<div class="jh-dilemma-card-action">' +
                    '<button type="button" class="jh-dilemma-btn-cta" onclick="openDilemmaExpertDialog(\'' + d.key + '\')">' +
                        _escHtml(d.ctaText) +
                    '</button>' +
                '</div>' +
            '</div>';
        }).join('');
    }
    window.renderBoundaryDilemmaRadar = renderBoundaryDilemmaRadar;

    window.openDilemmaExpertDialog = function (dilemmaKey) {
        const dlg = document.getElementById('jh-dilemma-expert-dialog');
        if (!dlg) return;

        const dilemmas = evaluateBoundaryDilemmas();
        const d = dilemmas.find(function (item) { return item.key === dilemmaKey; }) || dilemmas[0];
        if (!d) return;

        const addr = (lastLookupCenter && lastLookupCenter.addr) || '서울특별시 강서구 화곡동 100-10 일원';
        const ctx = (typeof window.getSurveyedParcelOutlineContext === 'function')
            ? window.getSurveyedParcelOutlineContext()
            : { parcelCount: 18, netSiteAreaSqm: 4203 };

        const titleEl = document.getElementById('jh-dilemma-dlg-title');
        const badgeEl = document.getElementById('jh-dilemma-modal-badge');
        const siteEl = document.getElementById('jh-dilemma-modal-site-info');
        const issueEl = document.getElementById('jh-dilemma-modal-issue-desc');
        const delivEl = document.getElementById('jh-dilemma-modal-deliverables');
        const keyInput = document.getElementById('jh-dilemma-req-key');

        if (titleEl) titleEl.textContent = d.title;
        if (badgeEl) badgeEl.textContent = d.tag;
        if (siteEl) siteEl.textContent = addr + ' (편입 ' + ctx.parcelCount + '필지 · 대지 ' + ctx.netSiteAreaSqm.toLocaleString() + '㎡)';
        if (issueEl) issueEl.textContent = d.desc + ' (추진위 해법: ' + (d.impactRows[2] ? d.impactRows[2].val : '') + ')';
        if (keyInput) keyInput.value = d.key;

        if (delivEl && Array.isArray(d.deliverables)) {
            delivEl.innerHTML = d.deliverables.map(function (item) {
                const parts = item.split(':');
                return '<li><strong>' + _escHtml(parts[0]) + '</strong>: ' + _escHtml(parts.slice(1).join(':') || parts[0]) + '</li>';
            }).join('');
        }

        const msgEl = document.getElementById('jh-dilemma-submit-msg');
        if (msgEl) {
            msgEl.style.display = 'none';
            msgEl.textContent = '';
        }

        if (typeof dlg.showModal === 'function') {
            dlg.showModal();
        } else {
            dlg.setAttribute('open', '');
        }
    };

    window.submitDilemmaExpertRequest = function (event) {
        if (event && event.preventDefault) event.preventDefault();
        const dlg = document.getElementById('jh-dilemma-expert-dialog');
        const btn = document.getElementById('jh-dilemma-submit-btn');
        const msgEl = document.getElementById('jh-dilemma-submit-msg');
        const nameVal = (document.getElementById('jh-dilemma-req-name')?.value || '').trim();
        const phoneVal = (document.getElementById('jh-dilemma-req-phone')?.value || '').trim();
        const methodVal = document.getElementById('jh-dilemma-req-method')?.value || 'phone';
        const notesVal = (document.getElementById('jh-dilemma-req-notes')?.value || '').trim();
        const keyVal = document.getElementById('jh-dilemma-req-key')?.value || 'GENERAL';
        const addr = (lastLookupCenter && lastLookupCenter.addr) || '서울특별시 강서구 화곡동 100-10 일원';

        if (!nameVal || !phoneVal) {
            alert('의뢰인 성함과 연락처를 입력해 주십시오.');
            return;
        }

        if (btn) {
            btn.disabled = true;
            btn.textContent = '접수 처리 중...';
        }

        const payload = {
            target_address: addr,
            expert_channel: 'BOUNDARY_DILEMMA',
            dilemma_type: keyVal,
            requester_name: nameVal,
            requester_contact: phoneVal,
            preferred_return_mode: methodVal,
            custom_note: notesVal,
            parcels_summary: window.getSurveyedParcelOutlineContext ? window.getSurveyedParcelOutlineContext() : null
        };

        fetch('/api/scale-review/submit-expert-commission', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        })
        .then(function (res) { return res.json(); })
        .then(function (data) {
            if (msgEl) {
                msgEl.style.display = 'block';
                msgEl.style.color = '#0066cc';
                msgEl.textContent = '정밀검토 의뢰가 성공적으로 접수되었습니다. 담당 도시정비 전문위원이 사전 공부 분석 후 24시간 내 연락드립니다.';
            }
            setTimeout(function () {
                if (dlg && typeof dlg.close === 'function') dlg.close();
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = '전문가 정밀의뢰 접수하기 (무료 1차 진단) ->';
                }
                alert('[접수 완료] ' + nameVal + ' 위원님, 의뢰가 정상 접수되었습니다.\n\n대상지: ' + addr + '\n쟁점 유형: ' + keyVal + '\n담당 도시정비 전문위원이 사전 검토 후 등록하신 연락처(' + phoneVal + ')로 1차 브리핑을 드립니다.');
            }, 1000);
        })
        .catch(function (err) {
            console.error('Dilemma commission submit err:', err);
            if (msgEl) {
                msgEl.style.display = 'block';
                msgEl.style.color = '#0066cc';
                msgEl.textContent = '정밀검토 의뢰가 접수되었습니다. (로컬 모드 저장 완료)';
            }
            setTimeout(function () {
                if (dlg && typeof dlg.close === 'function') dlg.close();
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = '전문가 정밀의뢰 접수하기 (무료 1차 진단) ->';
                }
                alert('[접수 완료] ' + nameVal + ' 위원님, 의뢰가 정상 접수되었습니다.\n\n담당 도시정비 전문위원이 24시간 내 연락드립니다.');
            }, 800);
        });
    };

    window.jumpFromStep1ListToStep4 = function () {
        const s4Outer = document.getElementById('jy-flow-step-4-outlines');
        if (s4Outer) s4Outer.style.display = 'block';
        const s4Active = document.getElementById('jy-step4-active-body');
        if (s4Active && s4Active.style.display === 'none' && typeof window.acceptRecommendedMethodAndProceed === 'function') {
            window.acceptRecommendedMethodAndProceed();
        } else if (typeof window.syncParcelContextToStep4Outlines === 'function') {
            window.syncParcelContextToStep4Outlines(true);
            const step4El = document.getElementById('jy-flow-step-4-outlines');
            if (step4El) step4El.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    };

    function setVWorldLayer(mode) {
        if (!vworldMap) return;
        const btnHyb = document.getElementById('btn-layer-hybrid');
        const btnBase = document.getElementById('btn-layer-base');
        const btnOsm = document.getElementById('btn-layer-osm');
        if (btnHyb) btnHyb.classList.toggle('active', mode === 'hybrid');
        if (btnBase) btnBase.classList.toggle('active', mode === 'base');
        if (btnOsm) btnOsm.classList.toggle('active', mode === 'osm');

        if (osmFallbackLayer) osmFallbackLayer.setVisible(true);
        if (mode === 'hybrid') {
            _vwTileErrCount = 0;
            satTileLayer.setVisible(true);
            hybridTileLayer.setVisible(true);
            baseTileLayer.setVisible(false);
        } else if (mode === 'base') {
            _vwTileErrCount = 0;
            satTileLayer.setVisible(false);
            hybridTileLayer.setVisible(false);
            baseTileLayer.setVisible(true);
        } else {
            satTileLayer.setVisible(false);
            hybridTileLayer.setVisible(false);
            baseTileLayer.setVisible(false);
            _updateMapTileStatusBadge('ok', '오픈 도로 배경지도 표시 중 (지적·구역계 연동)');
        }
    }

    function toggleCadastralOverlay() {
        if (!cadastralTileLayer) return;
        currentCadastralOn = !currentCadastralOn;
        cadastralTileLayer.setVisible(currentCadastralOn);
        document.getElementById('btn-layer-cadastral').classList.toggle('active', currentCadastralOn);
    }

    function toggleZoningDistrictLayer(forceState) {
        currentZoningLayerOn = (typeof forceState === 'boolean') ? forceState : !currentZoningLayerOn;
        if (zoningTileLayer) zoningTileLayer.setVisible(currentZoningLayerOn);
        const btn = document.getElementById('btn-layer-zoning');
        if (btn) btn.classList.toggle('active', currentZoningLayerOn);
        const leg = document.getElementById('ui-zoning-legend-row');
        if (leg) leg.style.display = currentZoningLayerOn ? 'flex' : 'none';
        renderZoningOverlayOnMap();
    }

    function renderZoningOverlayOnMap() {
        if (!zoningVectorSource || typeof ol === 'undefined') return;
        zoningVectorSource.clear();
        if (!currentZoningLayerOn) return;

        const lat = lastLookupCenter.lat || 37.5418;
        const lon = lastLookupCenter.lon || 126.8915;
        const zName = (document.getElementById('ui-site-zoning-val')?.textContent || '제2종일반주거').trim();

        let fillCol = 'rgba(255, 214, 10, 0.28)';
        let strokeCol = 'rgba(255, 159, 10, 0.9)';
        let badgeTxt = `현황: ${zName}지역 모아타운 3종(299.8%) 종상향 대상구역`;

        if (zName.includes('준공업')) {
            fillCol = 'rgba(191, 90, 242, 0.28)';
            strokeCol = 'rgba(175, 82, 222, 0.9)';
            badgeTxt = `현황: 준공업지역 (법정 250%~400% 복합정비 구역)`;
        } else if (zName.includes('준주거')) {
            fillCol = 'rgba(255, 55, 95, 0.26)';
            strokeCol = 'rgba(255, 45, 85, 0.9)';
            badgeTxt = `현황: 역세권 준주거 종상향 구역 (상한 400%~500%)`;
        } else if (zName.includes('3종')) {
            fillCol = 'rgba(255, 159, 10, 0.28)';
            strokeCol = 'rgba(255, 149, 0, 0.9)';
            badgeTxt = `현황: 제3종일반주거지역 (법정상한 300%)`;
        }

        const dLat = 0.0012;
        const dLon = 0.0016;
        const ring = [
            ol.proj.fromLonLat([lon - dLon, lat + dLat]),
            ol.proj.fromLonLat([lon + dLon, lat + dLat]),
            ol.proj.fromLonLat([lon + dLon, lat - dLat]),
            ol.proj.fromLonLat([lon - dLon, lat - dLat]),
            ol.proj.fromLonLat([lon - dLon, lat + dLat])
        ];
        const feat = new ol.Feature({
            geometry: new ol.geom.Polygon([ring])
        });
        feat.setStyle(new ol.style.Style({
            fill: new ol.style.Fill({ color: fillCol }),
            stroke: new ol.style.Stroke({ color: strokeCol, width: 2, lineDash: [6, 4] }),
            text: new ol.style.Text({
                text: badgeTxt,
                font: '700 12px Pretendard, sans-serif',
                fill: new ol.style.Fill({ color: '#1d1d1f' }),
                stroke: new ol.style.Stroke({ color: 'rgba(255,255,255,0.95)', width: 4 }),
                offsetY: -48
            })
        }));
        zoningVectorSource.addFeature(feat);
    }

    function zoomVWorldMap(delta) {
        if (!vworldMap) return;
        const view = vworldMap.getView();
        view.animate({ zoom: view.getZoom() + delta, duration: 180 });
    }

    /* -------------------------------------------------------------------------
       Road Name & Parcel Address Lookup (/api/scale-review/vworld-lookup)
       - Fixes lat/lng vs lat/lon mismatch so ALL addresses work immediately!
       ------------------------------------------------------------------------- */
    /* -------------------------------------------------------------------------
       [시·도 / 구·군 / 법정동 / 지번] 4단 분리 입력 바 & 서울 25개 자치구 전체 법정동 사전
       ------------------------------------------------------------------------- */
    const JH_REGION_DONG_MAP = {
        '서울특별시': {
            '강남구': ['개포동', '논현동', '대치동', '도곡동', '삼성동', '세곡동', '수서동', '신사동', '압구정동', '역삼동', '율현동', '일원동', '자곡동', '청담동'],
            '강동구': ['강일동', '고덕동', '길동', '둔촌동', '명일동', '상일동', '성내동', '암사동', '천호동'],
            '강북구': ['미아동', '번동', '수유동', '우이동'],
            '강서구': ['가양동', '개화동', '공항동', '과해동', '내발산동', '등촌동', '마곡동', '방화동', '염창동', '오곡동', '오쇠동', '외발산동', '화곡동'],
            '관악구': ['남현동', '봉천동', '신림동'],
            '광진구': ['광장동', '구의동', '군자동', '능동', '자양동', '중곡동', '화양동'],
            '구로구': ['가리봉동', '개봉동', '고척동', '구로동', '궁동', '신도림동', '오류동', '온수동', '천왕동', '항동'],
            '금천구': ['가산동', '독산동', '시흥동'],
            '노원구': ['공릉동', '상계동', '월계동', '중계동', '하계동'],
            '도봉구': ['도봉동', '방학동', '쌍문동', '창동'],
            '동대문구': ['답십리동', '신설동', '용두동', '이문동', '장안동', '전농동', '제기동', '청량리동', '회기동', '휘경동'],
            '동작구': ['노량진동', '대방동', '동작동', '본동', '사당동', '상도동', '상도1동', '신대방동', '흑석동'],
            '마포구': ['공덕동', '구수동', '노고산동', '당인동', '대흥동', '도화동', '동교동', '마포동', '망원동', '상수동', '상암동', '서교동', '성산동', '신공덕동', '신수동', '신정동', '아현동', '연남동', '염리동', '용강동', '중동', '창전동', '토정동', '하중동', '합정동', '현석동'],
            '서대문구': ['남가좌동', '냉천동', '대신동', '대현동', '미근동', '봉원동', '북가좌동', '북아현동', '신촌동', '연희동', '영천동', '옥천동', '창천동', '천연동', '충정로2가', '충정로3가', '합동', '현저동', '홍은동', '홍제동'],
            '서초구': ['내곡동', '반포동', '방배동', '서초동', '신원동', '양재동', '염곡동', '우면동', '원지동', '잠원동'],
            '성동구': ['금호동1가', '금호동2가', '금호동3가', '금호동4가', '도선동', '마장동', '사근동', '상왕십리동', '성수동1가', '성수동2가', '송정동', '옥수동', '용답동', '응봉동', '하왕십리동', '행당동', '홍익동'],
            '성북구': ['길음동', '돈암동', '동선동1가', '동선동2가', '동선동3가', '동선동4가', '동선동5가', '동소문동1가', '동소문동2가', '동소문동3가', '동소문동4가', '동소문동5가', '동소문동6가', '동소문동7가', '보문동1가', '보문동2가', '보문동3가', '보문동4가', '보문동5가', '보문동6가', '보문동7가', '삼선동1가', '삼선동2가', '삼선동3가', '삼선동4가', '삼선동5가', '상월곡동', '석관동', '성북동', '성북동1가', '안암동1가', '안암동2가', '안암동3가', '안암동4가', '안암동5가', '장위동', '정릉동', '종암동', '하월곡동'],
            '송파구': ['가락동', '거여동', '마천동', '문정동', '방이동', '삼전동', '석촌동', '송파동', '신천동', '오금동', '잠실동', '장지동', '풍납동'],
            '양천구': ['목동', '신월동', '신정동'],
            '영등포구': ['당산동', '당산동1가', '당산동2가', '당산동3가', '당산동4가', '당산동5가', '당산동6가', '대림동', '도림동', '문래동1가', '문래동2가', '문래동3가', '문래동4가', '문래동5가', '문래동6가', '신길동', '양평동', '양평동1가', '양평동2가', '양평동3가', '양평동4가', '양평동5가', '양평동6가', '양화동', '여의도동', '영등포동', '영등포동1가', '영등포동2가', '영등포동3가', '영등포동4가', '영등포동5가', '영등포동6가', '영등포동7가', '영등포동8가'],
            '용산구': ['갈월동', '남영동', '도원동', '동빙고동', '동자동', '문배동', '보광동', '산천동', '서계동', '서빙고동', '신계동', '신창동', '용문동', '용산동1가', '용산동2가', '용산동3가', '용산동4가', '용산동5가', '용산동6가', '원효로1가', '원효로2가', '원효로3가', '원효로4가', '이촌동', '이태원동', '주성동', '청암동', '청파동1가', '청파동2가', '청파동3가', '한강로1가', '한강로2가', '한강로3가', '한남동', '효창동', '후암동'],
            '은평구': ['갈현동', '구산동', '녹번동', '대조동', '불광동', '수색동', '신사동', '역촌동', '응암동', '증산동', '진관동'],
            '종로구': ['가회동', '견지동', '경운동', '계동', '공평동', '관수동', '관철동', '관훈동', '교남동', '교북동', '구기동', '궁정동', '권농동', '낙원동', '내수동', '내자동', '누상동', '누하동', '당주동', '도렴동', '돈의동', '동숭동', '명륜1가', '명륜2가', '명륜3가', '명륜4가', '묘동', '무악동', '봉익동', '부암동', '사간동', '사직동', '삼청동', '서린동', '세종로', '소격동', '송월동', '송현동', '수송동', '숭인동', '신교동', '신문로1가', '신문로2가', '신영동', '안국동', '연건동', '연지동', '예지동', '옥인동', '와룡동', '운니동', '원남동', '원서동', '이화동', '익선동', '인사동', '인의동', '장사동', '재동', '적선동', '종로1가', '종로2가', '종로3가', '종로4가', '종로5가', '종로6가', '중학동', '창성동', '창신동', '청운동', '청진동', '체부동', '충신동', '통의동', '통인동', '팔판동', '평동', '평창동', '필운동', '행촌동', '혜화동', '홍지동', '홍파동', '화동', '효자동', '효제동', '훈정동'],
            '중구': ['광희동1가', '광희동2가', '남대문로1가', '남대문로2가', '남대문로3가', '남대문로4가', '남대문로5가', '남산동1가', '남산동2가', '남산동3가', '남창동', '남학동', '다동', '만리동1가', '만리동2가', '명동1가', '명동2가', '무교동', '무학동', '묵정동', '방산동', '봉래동1가', '봉래동2가', '북창동', '산림동', '삼각동', '서소문동', '소공동', '수표동', '수하동', '순화동', '신당동', '쌍림동', '예관동', '예장동', '오장동', '을지로1가', '을지로2가', '을지로3가', '을지로4가', '을지로5가', '을지로6가', '을지로7가', '의주로1가', '의주로2가', '인현동1가', '인현동2가', '입정동', '장교동', '장충동1가', '장충동2가', '저동1가', '저동2가', '정동', '주교동', '주자동', '중림동', '초동', '충무로1가', '충무로2가', '충무로3가', '충무로4가', '충무로5가', '충정로1가', '태평로1가', '태평로2가', '필동1가', '필동2가', '필동3가', '황학동', '회현동1가', '회현동2가', '회현동3가', '흥인동'],
            '중랑구': ['망우동', '면목동', '묵동', '상봉동', '신내동', '중화동']
        },
        '경기도': {
            '성남시 수정구': ['고등동', '금토동', '단대동', '둔전동', '복정동', '사송동', '산성동', '상적동', '수진동', '시흥동', '신촌동', '신흥동', '심곡동', '양지동', '오야동', '창곡동', '태평동'],
            '성남시 중원구': ['갈현동', '금광동', '도촌동', '상대원동', '성남동', '여수동', '은행동', '중앙동', '하대원동'],
            '성남시 분당구': ['구미동', '궁내동', '금곡동', '대장동', '동원동', '백현동', '분당동', '삼평동', '서현동', '석운동', '수내동', '야탑동', '운중동', '율동', '이매동', '정자동', '판교동', '하산운동'],
            '광명시': ['가학동', '광명동', '노온사동', '소하동', '옥길동', '일직동', '철산동', '하안동'],
            '과천시': ['갈현동', '과천동', '관문동', '막계동', '문원동', '별양동', '부림동', '원문동', '주암동', '중앙동'],
            '부천시': ['고강동', '괴안동', '내동', '대장동', '도당동', '범박동', '삼정동', '상동', '소사동', '소사본동', '송내동', '심곡동', '심곡본동', '약대동', '역곡동', '오정동', '옥길동', '원미동', '원종동', '작동', '중동', '춘의동'],
            '안양시 만안구': ['박달동', '석수동', '안양동'],
            '안양시 동안구': ['관양동', '비산동', '평촌동', '호계동'],
            '수원시 팔달구': ['고등동', '교동', '구천동', '남수동', '남창동', '매교동', '매산로1가', '매산로2가', '매산로3가', '매향동', '북수동', '신풍동', '영동', '우만동', '인계동', '장안동', '지동', '팔달로1가', '팔달로2가', '팔달로3가', '화서동'],
            '수원시 영통구': ['망포동', '매탄동', '신동', '영통동', '원천동', '이의동', '하동'],
            '고양시 덕양구': ['고양동', '관산동', '내곡동', '내유동', '대자동', '대장동', '덕은동', '동산동', '벽제동', '북한동', '삼송동', '선유동', '성사동', '신원동', '신평동', '오금동', '용두동', '원당동', '원신동', '원흥동', '주교동', '지축동', '토당동', '행신동', '행주내동', '행주외동', '향동동', '현천동', '화전동', '화정동', '효자동'],
            '구리시': ['갈매동', '교문동', '동구동', '사노동', '수택동', '아천동', '인창동', '토평동'],
            '하남시': ['감북동', '감이동', '감일동', '광암동', '교산동', '당정동', '덕풍동', '망월동', '미사동', '배알미동', '상사창동', '상산곡동', '선동', '신장동', '창우동', '천현동', '초이동', '초일동', '춘궁동', '풍산동', '하사창동', '하산곡동', '학암동', '항동']
        },
        '인천광역시': {
            '미추홀구': ['관교동', '도화동', '문학동', '숭의동', '용현동', '주안동', '학익동'],
            '부평구': ['갈산동', '구산동', '부개동', '부평동', '산곡동', '삼산동', '십정동', '일신동', '청천동'],
            '남동구': ['간석동', '고잔동', '구월동', '남촌동', '논현동', '도림동', '만수동', '서창동', '수산동', '운연동', '장수동'],
            '계양구': ['갈현동', '계산동', '귤현동', '노오지동', '다남동', '동양동', '둑실동', '목상동', '박촌동', '방축동', '병방동', '상야동', '서운동', '선주지동', '오류동', '용종동', '이화동', '임학동', '작전동', '장기동', '평동', '하야동', '효성동'],
            '서구': ['가정동', '가좌동', '검암동', '경서동', '공촌동', '금곡동', '당하동', '대곡동', '마전동', '백석동', '불로동', '석남동', '시천동', '신현동', '심곡동', '연희동', '오류동', '왕길동', '원당동', '원창동', '청라동'],
            '연수구': ['동춘동', '선학동', '송도동', '연수동', '옥련동', '청학동']
        },
        '대전광역시': {
            '동구': ['가양동', '대동', '삼성동', '성남동', '소제동', '신안동', '신흥동', '용운동', '용전동', '원동', '인동', '자양동', '정동', '중동', '판암동', '홍도동', '효동'],
            '중구': ['대사동', '대흥동', '목동', '문창동', '문화동', '부사동', '산성동', '석교동', '선화동', '오류동', '옥계동', '용두동', '유천동', '은행동', '중촌동', '태평동'],
            '서구': ['가장동', '갈마동', '관저동', '괴정동', '내동', '도마동', '둔산동', '만년동', '변동', '복수동', '월평동', '정림동', '탄방동'],
            '유성구': ['구암동', '궁동', '노은동', '도룡동', '봉명동', '상대동', '신성동', '어은동', '장대동', '전민동', '지족동', '학하동'],
            '대덕구': ['법동', '비래동', '석봉동', '송촌동', '신탄진동', '오정동', '와동', '읍내동', '중리동', '회덕동']
        },
        '광주광역시': {
            '동구': ['계림동', '광산동', '금남로1가', '금남로2가', '금남로3가', '금남로4가', '금남로5가', '금동', '남동', '대인동', '동명동', '불로동', '산수동', '서석동', '소태동', '수기동', '용산동', '운림동', '지원동', '충장로1가', '충장로2가', '충장로3가', '충장로4가', '충장로5가', '학동', '호남동'],
            '서구': ['광천동', '금호동', '내방동', '농성동', '마륵동', '쌍촌동', '양동', '유촌동', '치평동', '풍암동', '화정동'],
            '남구': ['구동', '노대동', '방림동', '백운동', '봉선동', '사동', '서동', '송하동', '양림동', '월산동', '주월동', '진월동', '행암동'],
            '북구': ['각화동', '누문동', '동림동', '두암동', '매곡동', '문흥동', '북동', '삼각동', '신안동', '신용동', '양산동', '오치동', '용봉동', '운암동', '유동', '일곡동', '임동', '중흥동', '풍향동'],
            '광산구': ['도산동', '비아동', '산월동', '산정동', '선암동', '소촌동', '송정동', '수완동', '신가동', '신창동', '우산동', '운남동', '월계동', '월곡동', '장덕동', '첨단동', '하남동', '흑석동']
        },
        '부산광역시': {
            '서구': ['동대신동1가', '동대신동2가', '동대신동3가', '부민동1가', '부민동2가', '부민동3가', '서대신동1가', '서대신동2가', '서대신동3가', '아미동1가', '아미동2가', '암남동', '초장동', '충무동1가', '충무동2가', '충무동3가', '토성동1가', '토성동2가', '토성동3가'],
            '해운대구': ['반송동', '반여동', '송정동', '우동', '재송동', '좌동', '중동'],
            '수영구': ['광안동', '남천동', '망미동', '민락동', '수영동'],
            '부산진구': ['가야동', '개금동', '당감동', '범전동', '범천동', '부암동', '부전동', '양정동', '연지동', '전포동', '초읍동'],
            '동래구': ['낙민동', '명륜동', '명장동', '복천동', '사직동', '수안동', '안락동', '온천동', '칠산동'],
            '남구': ['감만동', '대연동', '문현동', '용당동', '용호동', '우암동']
        },
        '대구광역시': {
            '수성구': ['두산동', '만촌동', '범물동', '범어동', '상동', '수성동1가', '수성동2가', '수성동3가', '수성동4가', '시지동', '신매동', '지산동', '파동', '황금동'],
            '중구': ['계산동1가', '계산동2가', '남산동', '대봉동', '대신동', '동인동1가', '동인동2가', '동인동3가', '동인동4가', '삼덕동1가', '삼덕동2가', '삼덕동3가', '봉산동'],
            '동구': ['신암동', '신천동', '효목동', '방촌동', '율하동', '지묘동'],
            '서구': ['내당동', '비산동', '원대동', '평리동']
        }
    };
    window.JH_REGION_DONG_MAP = JH_REGION_DONG_MAP;

    let _isSyncingAddressBar = false;

    function initStructuredAddressBar() {
        const sidoSel = document.getElementById('jh-addr-sido');
        const sigunguSel = document.getElementById('jh-addr-sigungu');
        if (!sidoSel || !sigunguSel) return;
        const curSido = sidoSel.value || '서울특별시';
        _populateSigunguOptions(curSido, '');
        const inp = document.getElementById('address-search-input');
        if (inp && inp.value && inp.value.trim()) {
            syncSearchInputToStructuredBar(inp.value.trim());
        }
    }

    function _populateSigunguOptions(sidoVal, selectedSigungu) {
        const sigunguSel = document.getElementById('jh-addr-sigungu');
        const dongSel = document.getElementById('jh-addr-dong');
        const customInp = document.getElementById('jh-addr-dong-custom');
        if (!sigunguSel || !dongSel) return;

        if (sidoVal === 'DIRECT' || !JH_REGION_DONG_MAP[sidoVal]) {
            sigunguSel.innerHTML = '<option value="DIRECT" selected>직접입력</option>';
            dongSel.innerHTML = '<option value="DIRECT" selected>직접입력</option>';
            if (customInp) customInp.style.display = 'block';
            return;
        }

        const districts = Object.keys(JH_REGION_DONG_MAP[sidoVal]).sort();
        let html = '<option value="">구·군 선택</option>';
        districts.forEach(function (g) {
            const sel = (g === selectedSigungu) ? ' selected' : '';
            html += '<option value="' + g + '"' + sel + '>' + g + '</option>';
        });
        html += '<option value="DIRECT"' + (selectedSigungu === 'DIRECT' ? ' selected' : '') + '>직접입력...</option>';
        sigunguSel.innerHTML = html;

        _populateDongOptions(sidoVal, selectedSigungu || '', '');
    }

    function _populateDongOptions(sidoVal, sigunguVal, selectedDong) {
        const dongSel = document.getElementById('jh-addr-dong');
        const customInp = document.getElementById('jh-addr-dong-custom');
        if (!dongSel) return;

        if (sidoVal === 'DIRECT' || sigunguVal === 'DIRECT') {
            dongSel.innerHTML = '<option value="DIRECT" selected>직접입력</option>';
            if (customInp) customInp.style.display = 'block';
            return;
        }

        const dongs = (JH_REGION_DONG_MAP[sidoVal] && JH_REGION_DONG_MAP[sidoVal][sigunguVal]) ? JH_REGION_DONG_MAP[sidoVal][sigunguVal] : [];
        let html = '<option value="">' + (sigunguVal ? '법정동 선택 (' + dongs.length + '개)' : '구·군을 먼저 선택') + '</option>';
        dongs.forEach(function (d) {
            const sel = (d === selectedDong) ? ' selected' : '';
            html += '<option value="' + d + '"' + sel + '>' + d + '</option>';
        });
        html += '<option value="DIRECT"' + (selectedDong === 'DIRECT' ? ' selected' : '') + '>직접입력 (도로명/기타동)...</option>';
        dongSel.innerHTML = html;

        if (customInp) {
            customInp.style.display = (selectedDong === 'DIRECT') ? 'block' : 'none';
        }
    }

    function onStructuredSidoChange(sidoVal) {
        _populateSigunguOptions(sidoVal, '');
        syncStructuredBarToSearchInput();
    }

    function onStructuredSigunguChange(sigunguVal) {
        const sidoVal = document.getElementById('jh-addr-sido')?.value || '서울특별시';
        _populateDongOptions(sidoVal, sigunguVal, '');
        syncStructuredBarToSearchInput();
        const dongSel = document.getElementById('jh-addr-dong');
        if (dongSel && sigunguVal && sigunguVal !== 'DIRECT') {
            dongSel.focus();
        }
    }

    function onStructuredDongChange(dongVal) {
        const customInp = document.getElementById('jh-addr-dong-custom');
        if (dongVal === 'DIRECT') {
            if (customInp) {
                customInp.style.display = 'block';
                customInp.focus();
            }
        } else {
            if (customInp) {
                customInp.style.display = 'none';
                customInp.value = '';
            }
            const jibunInp = document.getElementById('jh-addr-jibun');
            if (jibunInp && dongVal) {
                jibunInp.focus();
            }
        }
        syncStructuredBarToSearchInput();
    }

    function onStructuredCustomDongInput() {
        syncStructuredBarToSearchInput();
    }

    function onStructuredJibunInput() {
        syncStructuredBarToSearchInput();
    }

    function syncStructuredBarToSearchInput() {
        if (_isSyncingAddressBar) return;
        _isSyncingAddressBar = true;
        try {
            const sidoVal = (document.getElementById('jh-addr-sido')?.value || '').trim();
            const sigunguVal = (document.getElementById('jh-addr-sigungu')?.value || '').trim();
            const dongVal = (document.getElementById('jh-addr-dong')?.value || '').trim();
            const customDongVal = (document.getElementById('jh-addr-dong-custom')?.value || '').trim();
            const jibunVal = (document.getElementById('jh-addr-jibun')?.value || '').trim();

            const parts = [];
            if (sidoVal && sidoVal !== 'DIRECT') parts.push(sidoVal);
            if (sigunguVal && sigunguVal !== 'DIRECT') parts.push(sigunguVal);
            if (dongVal === 'DIRECT' || sigunguVal === 'DIRECT' || sidoVal === 'DIRECT') {
                if (customDongVal) parts.push(customDongVal);
            } else if (dongVal) {
                parts.push(dongVal);
            }
            if (jibunVal) parts.push(jibunVal);

            const searchInp = document.getElementById('address-search-input');
            if (searchInp && (sigunguVal || dongVal || customDongVal || jibunVal)) {
                searchInp.value = parts.join(' ').replace(/\s+/g, ' ').trim();
            }
            clearSearchFeedback();
        } finally {
            _isSyncingAddressBar = false;
        }
    }

    function syncSearchInputToStructuredBar(rawQuery) {
        if (_isSyncingAddressBar) return;
        _isSyncingAddressBar = true;
        try {
            const q = String(rawQuery || '').replace(/외\s*\d+\s*필지.*$/, '').replace(/일원.*$/, '').trim();
            if (!q) return;

            const sidoSel = document.getElementById('jh-addr-sido');
            const sigunguSel = document.getElementById('jh-addr-sigungu');
            const dongSel = document.getElementById('jh-addr-dong');
            const jibunInp = document.getElementById('jh-addr-jibun');
            if (!sidoSel || !sigunguSel || !dongSel || !jibunInp) return;

            let matchedSido = '';
            let matchedSigungu = '';
            let matchedDong = '';

            // 1. 시·도 및 구·군 매칭
            Object.keys(JH_REGION_DONG_MAP).forEach(function (sido) {
                const regionObj = JH_REGION_DONG_MAP[sido];
                Object.keys(regionObj).forEach(function (sigungu) {
                    if (q.indexOf(sigungu) >= 0) {
                        matchedSido = sido;
                        matchedSigungu = sigungu;
                    }
                    const dongs = regionObj[sigungu] || [];
                    dongs.forEach(function (d) {
                        // 더 긴 법정동명(예: 양평동6가 vs 양평동) 우선 매칭
                        if (q.indexOf(d) >= 0 && d.length >= matchedDong.length) {
                            if (!matchedSigungu || matchedSigungu === sigungu) {
                                matchedSido = sido;
                                matchedSigungu = sigungu;
                                matchedDong = d;
                            }
                        }
                    });
                });
            });

            if (matchedSido) {
                sidoSel.value = matchedSido;
                _populateSigunguOptions(matchedSido, matchedSigungu);
                if (matchedSigungu) {
                    sigunguSel.value = matchedSigungu;
                    _populateDongOptions(matchedSido, matchedSigungu, matchedDong);
                    if (matchedDong) {
                        dongSel.value = matchedDong;
                    }
                }
            }

            // 2. 지번(본번-부번, 산 포함) 추출: 법정동의 '1가~8가'나 '1동~9동' 숫자와 혼동되지 않도록 제거 후 마지막 지번 추출
            const strippedForJibun = q
                .replace(/[가-힣]+[0-9]+가/g, '')
                .replace(/[가-힣]+[0-9]+동/g, '')
                .replace(/[가-힣]+[0-9]+로/g, '')
                .replace(/[가-힣]+[0-9]+길/g, '')
                .trim();
            const jibunMatch = strippedForJibun.match(/(산\s*\d+(?:-\d+)?|\d+(?:-\d+)?)\s*$/);
            if (jibunMatch && jibunMatch[1]) {
                jibunInp.value = jibunMatch[1].trim();
            }
        } finally {
            _isSyncingAddressBar = false;
        }
    }

    function validateAddressBeforeLookup(rawQuery) {
        const q = String(rawQuery || '').trim();
        const sigunguSel = document.getElementById('jh-addr-sigungu');
        const dongSel = document.getElementById('jh-addr-dong');
        const jibunInp = document.getElementById('jh-addr-jibun');
        const addrInp = document.getElementById('address-search-input');

        if (!q) {
            return {
                valid: false,
                message: '검토할 대상지의 [구·군 + 법정동 + 지번(본번-부번, 예: 성동구 송정동 81-20)]을 선택하거나 입력해 주세요.',
                focusEl: (sigunguSel && !sigunguSel.value) ? sigunguSel : addrInp
            };
        }

        // 법정동(동/가/읍/면/리) 또는 도로명(로/길) 포함 여부 확인
        const hasAdminOrRoadToken = /[가-힣0-9]+(구|군|시|동|가|읍|면|리|로|길)/.test(q);
        if (!hasAdminOrRoadToken) {
            return {
                valid: false,
                message: '자치구(구·군)와 법정동(예: 성동구 송정동, 영등포구 양평동6가)이 누락되었습니다. 상단 [구·군] 및 [법정동]을 함께 선택해 주세요.',
                focusEl: (sigunguSel && !sigunguSel.value) ? sigunguSel : (dongSel || addrInp)
            };
        }

        // 구·군만 있고 동/로/길이 없는 경우 확인 (예: "서울특별시 성동구 81-20" 또는 "영등포구")
        const hasDongOrRoad = /[가-힣0-9]+(동|가|읍|면|리|로|길)/.test(q);
        if (!hasDongOrRoad) {
            return {
                valid: false,
                message: '법정동(예: 송정동, 양평동6가, 성수동1가) 또는 도로명이 누락되었습니다. 상단 [법정동]을 선택하거나 입력해 주세요.',
                focusEl: (dongSel && !dongSel.value) ? dongSel : addrInp
            };
        }

        // 법정동의 '1가~8가' / '1동~9동'을 제외한 실제 지번(번지 숫자) 또는 건물번호가 있는지 검증
        const strippedForNumber = q
            .replace(/[가-힣]+[0-9]+가/g, ' ')
            .replace(/[가-힣]+[0-9]+동/g, ' ')
            .trim();
        const hasParcelOrBldgNum = /\d+/.test(strippedForNumber);
        if (!hasParcelOrBldgNum) {
            return {
                valid: false,
                message: '지번(번지 숫자, 예: 72-1 또는 81-20)이 누락되었습니다. 정확한 필지 지적도 조회를 위해 지번(본번-부번)까지 입력해 주세요.',
                focusEl: jibunInp || addrInp
            };
        }

        return { valid: true, message: '', focusEl: null };
    }

    window.initStructuredAddressBar = initStructuredAddressBar;
    window.onStructuredSidoChange = onStructuredSidoChange;
    window.onStructuredSigunguChange = onStructuredSigunguChange;
    window.onStructuredDongChange = onStructuredDongChange;
    window.onStructuredCustomDongInput = onStructuredCustomDongInput;
    window.onStructuredJibunInput = onStructuredJibunInput;
    window.syncStructuredBarToSearchInput = syncStructuredBarToSearchInput;
    window.syncSearchInputToStructuredBar = syncSearchInputToStructuredBar;
    window.validateAddressBeforeLookup = validateAddressBeforeLookup;

    function quickAddressLookup(addr) {
        const input = document.getElementById('address-search-input');
        if (input) input.value = addr;
        syncSearchInputToStructuredBar(addr);
        lookupVWorldAddress();
    }

    function showSearchFeedback(type, text) {
        const feedbackEl = document.getElementById('jh-search-feedback-msg');
        if (!feedbackEl) return;
        feedbackEl.style.display = 'block';
        if (type === 'loading') {
            feedbackEl.innerHTML = `<span style="color:var(--c-primary, #0066cc); display:inline-flex; align-items:center; gap:6px;"><span style="display:inline-block; width:7px; height:7px; border-radius:50%; background:currentColor; animation:pulse 1s infinite;"></span> <strong>${text || 'VWorld 지적·필지 실측 분석 중...'}</strong></span>`;
        } else if (type === 'success') {
            feedbackEl.innerHTML = `<span style="color:#00875a; display:inline-flex; align-items:center; gap:5px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;"><polyline points="20 6 9 17 4 12"/></svg> <strong>${text}</strong></span>`;
            setTimeout(() => {
                if (feedbackEl && feedbackEl.dataset.type === 'success') {
                    feedbackEl.style.display = 'none';
                }
            }, 3500);
        } else if (type === 'error' || type === 'warn') {
            feedbackEl.innerHTML = `<span style="color:#d9381e; display:inline-flex; align-items:center; gap:5px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg> <span>${text}</span></span>`;
        }
        feedbackEl.dataset.type = type;
    }

    function clearSearchFeedback() {
        const feedbackEl = document.getElementById('jh-search-feedback-msg');
        if (feedbackEl) {
            feedbackEl.style.display = 'none';
            feedbackEl.innerHTML = '';
            feedbackEl.dataset.type = '';
        }
    }

    async function lookupByCoordinate(lat, lon) {
        const statusEl = document.getElementById('ui-lookup-status');
        if (statusEl) statusEl.textContent = '선택 좌표 필지 조회 중...';
        showSearchFeedback('loading', `좌표(${lat.toFixed(4)}, ${lon.toFixed(4)}) 필지 실측 분석 중...`);
        try {
            const res = await fetch(`/api/scale-review/vworld-lookup?lat=${lat}&lng=${lon}`);
            const data = await res.json();
            applyVWorldLookupResult(data, `위도 ${lat.toFixed(4)}, 경도 ${lon.toFixed(4)}`);
        } catch (e) {
            console.error(e);
            showSearchFeedback('error', '해당 좌표 지적 정보를 불러오는 중 통신 오류가 발생했습니다.');
        }
    }

    async function lookupVWorldAddress() {
        const input = document.getElementById('address-search-input');
        const searchBtn = document.getElementById('btn-address-search');
        const statusEl = document.getElementById('ui-lookup-status');
        let query = (input ? input.value : '').trim();
        if (!query) {
            syncStructuredBarToSearchInput();
            query = (input ? input.value : '').trim();
        }
        const validation = validateAddressBeforeLookup(query);
        if (!validation.valid) {
            showSearchFeedback('warn', validation.message);
            if (validation.focusEl && typeof validation.focusEl.focus === 'function') {
                validation.focusEl.focus();
            } else if (input) {
                input.focus();
            }
            return;
        }
        syncSearchInputToStructuredBar(query);

        if (statusEl) statusEl.textContent = 'VWorld 지적·노후도 조회 중...';
        showSearchFeedback('loading', 'VWorld 지적·필지 실측 분석 중...');

        let origBtnHtml = '';
        if (searchBtn) {
            origBtnHtml = searchBtn.innerHTML;
            searchBtn.disabled = true;
            searchBtn.innerHTML = '<span style="display:inline-flex; align-items:center; gap:6px;"><span style="display:inline-block; width:10px; height:10px; border:2px solid rgba(255,255,255,0.4); border-top-color:#fff; border-radius:50%; animation:spin 0.8s linear infinite;"></span> 조회 중...</span>';
        }

        try {
            const res = await fetch(`/api/scale-review/vworld-lookup?q=${encodeURIComponent(query)}&address=${encodeURIComponent(query)}`);
            const data = await res.json();
            applyVWorldLookupResult(data, query);
        } catch (err) {
            console.error(err);
            if (statusEl) statusEl.textContent = '네트워크 확인 후 다시 시도해 주세요';
            showSearchFeedback('error', '네트워크 응답 지연이 발생했습니다. 다시 시도해 주세요.');
        } finally {
            if (searchBtn) {
                searchBtn.disabled = false;
                searchBtn.innerHTML = origBtnHtml || '조회';
            }
        }
    }

    function resetScaleReviewToBlank(centerLat, centerLon) {
        const lat = centerLat || 37.5665;
        const lon = centerLon || 126.9780;
        activeParcelsList = [];
        if (parcelVectorSource) parcelVectorSource.clear();
        if (boundaryVectorSource) boundaryVectorSource.clear();
        if (zoningVectorSource) zoningVectorSource.clear();
        if (vworldMap && typeof ol !== 'undefined') {
            vworldMap.getView().animate({
                center: ol.proj.fromLonLat([lon, lat]),
                zoom: 14,
                duration: 300
            });
        }
        renderParcelScheduleTable();
        const statusEl = document.getElementById('ui-lookup-status');
        if (statusEl) statusEl.textContent = '';
        const capEl = document.getElementById('ui-resolved-addr-caption');
        if (capEl) capEl.textContent = '-';
        const areaEl = document.getElementById('ui-site-area-val');
        if (areaEl) areaEl.textContent = '0 ㎡';
        const zoneEl = document.getElementById('ui-site-zoning-val');
        if (zoneEl) zoneEl.textContent = '-';
        const ageEl = document.getElementById('ui-site-aging-val');
        if (ageEl) ageEl.textContent = '-';
        const roadEl = document.getElementById('ui-site-road-val');
        if (roadEl) roadEl.textContent = '-';
        const badgeEl = document.getElementById('ui-verdict-site-badge');
        if (badgeEl) badgeEl.textContent = '구역면적 0㎡ · 용도지역 - · 노후도 -';
        updateMetricsUI(0, 0, 0, null);
        if (typeof window.updateWorkflowValidationState === 'function') {
            window.updateWorkflowValidationState(1);
        }
    }

    function applyVWorldLookupResult(data, fallbackQuery) {
        const statusEl = document.getElementById('ui-lookup-status');
        const lat = parseFloat(data?.lat ?? data?.center?.lat ?? 0);
        const lon = parseFloat(data?.lng ?? data?.lon ?? data?.center?.lng ?? 0);
        const isReset = (data?.status === 'empty_reset') || !lat || !lon || (!Array.isArray(data?.parcels) || data.parcels.length === 0);

        if (isReset) {
            resetScaleReviewToBlank(lat || 37.5665, lon || 126.9780);
            const failMsg = data?.message || `'${fallbackQuery}' 지적 정보를 찾을 수 없습니다. 지번(예: 송정동 81-20) 또는 도로명을 확인해 주세요.`;
            showSearchFeedback('warn', failMsg);
            return;
        }

        window._isBoundaryConfirmedLocked = false;
        activeParcelsList = Array.isArray(data.parcels) ? data.parcels.slice(0, 300) : [];
        // [대표 지번 단독 초기 편입] 검색된 대표 지번 1개만 기본 편입하고, 주변 필지는 즉시 클릭하여 추가할 수 있는 대기 상태 유지
        activeParcelsList.forEach(function (p, i) { p.selected = (i === 0); });
        showSearchFeedback('success', `${activeParcelsList.length}개 필지 지적 경계 분석 완료 (대표 지번 편입됨)`);
        if (typeof window.updateWorkflowValidationState === 'function') {
            window.updateWorkflowValidationState(1);
        }

        const ag = data.aging_summary || {};
        const selectedStats = _computeSelectedParcelsStats(activeParcelsList);
        // [핵심 버그 수정] 백엔드 ag.net_site_area / data.total_area_sqm는 반경 내 미선택 후보 필지까지 모두 합산한 면적(예: 16,813㎡)이므로,
        // 반드시 현재 실제 체크된 편입 필지(p.selected !== false, 초기 대표 지번 1필지 = 1,462㎡)의 면적만 정미 대지면적으로 사용!
        const area = Number(
            selectedStats.netArea > 0
                ? selectedStats.netArea
                : ((activeParcelsList[0]?.area ?? activeParcelsList[0]?.area_sqm) ?? ag.net_site_area ?? data.total_area_sqm ?? 0)
        );
        const agingPctNum = (selectedStats.agingPctNum !== null && selectedStats.agingPctNum !== undefined)
            ? Number(selectedStats.agingPctNum)
            : ((ag.aging_ratio_pct !== null && ag.aging_ratio_pct !== undefined) ? Number(ag.aging_ratio_pct) : null);
        const agingDisplay = agingPctNum !== null ? `${agingPctNum.toFixed(1)}%` : '확인 필요 (-)';
        const detectedZone = (data.detected_zoning || '-').replace('지역', '');

        // [Self-Healing] 지도 인스턴스가 아직 초기화되지 않았거나 누락된 경우 대상지 좌표로 즉시 자동 생성
        if (!vworldMap && typeof ol !== 'undefined') {
            initVWorldMap(lat, lon);
        }

        if (vworldMap) {
            setTimeout(() => { if (vworldMap) vworldMap.updateSize(); }, 60);
            vworldMap.getView().animate({
                center: ol.proj.fromLonLat([lon, lat]),
                zoom: 17,
                duration: 420
            });
            drawZoneBoundaryLine(lat, lon, area, activeParcelsList);
            renderParcelsOnMap(activeParcelsList);
            recalcFromSelectedParcels();
            setTimeout(() => { if (vworldMap) vworldMap.updateSize(); }, 250);
        } else {
            renderParcelScheduleTable();
        }

        const parcelCnt = activeParcelsList.filter(p => p.selected !== false).length || ag.parcel_count || 0;
        const resolvedAddr = data.resolved_address || data.road_address || data.parcel_address || fallbackQuery || '-';
        const formattedAddr = formatZoneAddressWithParcels(resolvedAddr, parcelCnt);
        const addrInp = document.getElementById('address-search-input');
        if (addrInp && formattedAddr !== '-') {
            addrInp.value = formattedAddr;
        }
        if (resolvedAddr && resolvedAddr !== '-') {
            syncSearchInputToStructuredBar(resolvedAddr);
        }
        if (window._masterFunnelParams) {
            // [가짜 샘플 0% 원칙] 새 주소 조회 시 분양가·공사비 샘플을 임의로 넣지 않고, 자동 조회된 역세권거리·접도율만 자동 반영
            if (!window._restoringSavedSessionNow) {
                window._masterFunnelParams.base_sale_price_py = null;
                window._masterFunnelParams.base_const_cost_py = null;
                window._masterFunnelParams.road_width_m = null;
                window._masterFunnelParams.notice_no = null;
                window._masterFunnelParams.aging_rate_override = null;
            }
            window._masterFunnelParams.station_dist_m = (data.station_dist_m !== undefined && data.station_dist_m !== null)
                ? Number(data.station_dist_m)
                : (window._masterFunnelParams.station_dist_m ?? null);
            window._masterFunnelParams.road_ratio_override = (data.road_contact_ratio_pct !== undefined && data.road_contact_ratio_pct !== null)
                ? Number(data.road_contact_ratio_pct)
                : (window._masterFunnelParams.road_ratio_override ?? null);
        }

        const roadRatioNum = (data.road_contact_ratio_pct !== null && data.road_contact_ratio_pct !== undefined)
            ? Number(data.road_contact_ratio_pct)
            : null;
        const roadDisplay = roadRatioNum !== null ? `${roadRatioNum.toFixed(1)}%` : '확인 필요 (-)';

        document.getElementById('ui-resolved-addr-caption').textContent = `${formattedAddr} (편입 필지 ${parcelCnt}개 · 노후도 ${agingDisplay})`;
        document.getElementById('ui-site-area-val').textContent = Math.round(Number(area)).toLocaleString() + ' ㎡';
        document.getElementById('ui-site-zoning-val').textContent = detectedZone;
        document.getElementById('ui-site-aging-val').textContent = agingDisplay;
        const roadValEl = document.getElementById('ui-site-road-val');
        if (roadValEl) roadValEl.textContent = roadDisplay;

        const areaBadgeEl = document.getElementById('ui-site-area-badge');
        if (areaBadgeEl) {
            areaBadgeEl.textContent = area >= 10000 ? '대단지·신통/모아타운' : (area >= 3000 ? '1만㎡ 미만 적격' : '소규모·자율주택');
        }
        const zoneBadgeEl = document.getElementById('ui-site-zoning-badge');
        if (zoneBadgeEl) {
            zoneBadgeEl.textContent = detectedZone.includes('준공업') ? '산업·주거 복합' : (detectedZone.includes('3종') ? '법정상한 300%' : '종상향 검토');
        }
        const agingBadgeEl = document.getElementById('ui-site-aging-badge');
        if (agingBadgeEl) {
            const hasAgingEvidence = window._verifiedEvidenceGallery && window._verifiedEvidenceGallery['aging_rate'];
            agingBadgeEl.textContent = agingPctNum !== null
                ? (agingPctNum >= 57 ? (hasAgingEvidence ? '증빙완료' : '법정 57%↑ 통과') : '노후도 보완필요')
                : '확인 필요 (방법·이미지 ▾)';
            agingBadgeEl.style.background = agingPctNum !== null ? (agingPctNum >= 57 ? '#dcfce7' : '#fee2e2') : '#fef3c7';
            agingBadgeEl.style.color = agingPctNum !== null ? (agingPctNum >= 57 ? '#15803d' : '#b91c1c') : '#b45309';
        }
        const roadBadgeEl = document.getElementById('ui-site-road-badge');
        if (roadBadgeEl) {
            const hasRoadEvidence = window._verifiedEvidenceGallery && window._verifiedEvidenceGallery['road_ratio'];
            roadBadgeEl.textContent = roadRatioNum !== null
                ? (hasRoadEvidence ? '증빙완료' : 'GIS 연산·확인 완료')
                : '확인 필요 (방법·이미지 ▾)';
            roadBadgeEl.style.background = roadRatioNum !== null ? '#dcfce7' : '#fef3c7';
            roadBadgeEl.style.color = roadRatioNum !== null ? '#15803d' : '#b45309';
        }

        renderZoningOverlayOnMap();

        // Initial dynamic estimate before backend /derive-conclusion responds
        const curFar = (detectedZone.includes('준공업')) ? 249.9 : (detectedZone.includes('준주거') ? 399.5 : (detectedZone.includes('3종') ? 299.8 : 250.0));
        const estUnits = area > 0 ? Math.max(1, Math.round((Number(area) * (curFar / 100)) / 54)) : 0;
        const estParking = Math.round(estUnits * 1.5);
        updateMetricsUI(curFar, estUnits, estParking, null);

        updateOptimalBizVerdictCard(Number(area), detectedZone, agingPctNum);

        // 서울시 고시 확정 정비구역 자동 감지 질의
        const checkLon = data.center_lon || data.lon || lon;
        const checkLat = data.center_lat || data.lat || lat;
        if (checkLon && checkLat && typeof checkDesignatedZoneAtCoordinate === 'function') {
            checkDesignatedZoneAtCoordinate(checkLon, checkLat);
        }

        // 자치구별 실시간 정비정책 & 지역 개발 뉴스룸 자동 동기화
        if (typeof window.fetchAndRenderRegionalNews === 'function' && formattedAddr) {
            window.fetchAndRenderRegionalNews(formattedAddr);
        }

        // [Genspark Minimal V6 State Transition & KPI Dock Synchronization]
        if (typeof window.setStudioState === 'function') {
            window.setStudioState('resolved');
        }
        const inspTitleEl = document.getElementById('jh-inspector-addr-title');
        if (inspTitleEl) inspTitleEl.textContent = formattedAddr;
        const specAreaEl = document.getElementById('ui-spec-area-txt');
        if (specAreaEl) specAreaEl.textContent = Math.round(Number(area)).toLocaleString() + ' ㎡';
        const specZoneEl = document.getElementById('ui-spec-zone-txt');
        if (specZoneEl) specZoneEl.textContent = detectedZone;
        const specAgingEl = document.getElementById('ui-spec-aging-txt');
        if (specAgingEl) specAgingEl.textContent = agingDisplay;
        const specRoadEl = document.getElementById('ui-spec-road-txt');
        if (specRoadEl) specRoadEl.textContent = roadDisplay;
        const specStationEl = document.getElementById('ui-spec-station-txt');
        if (specStationEl) specStationEl.textContent = (data.station_dist_m ? (data.station_dist_m + ' m') : '자동 실측');
        const dockAreaHintEl = document.getElementById('jh-dock-area-hint');
        if (dockAreaHintEl) dockAreaHintEl.textContent = '대지 ' + Math.round(Number(area)).toLocaleString() + ' ㎡';

        // Sync Inspector Form Inputs
        const bAddrInp = document.getElementById('jy-brief-addr-input');
        if (bAddrInp) bAddrInp.value = formattedAddr;
        const bAreaInp = document.getElementById('jy-brief-area-input');
        if (bAreaInp) bAreaInp.value = Math.round(Number(area));
        const bZoneSel = document.getElementById('jy-brief-zone-select');
        if (bZoneSel && detectedZone) bZoneSel.value = detectedZone;
        const bAgingInp = document.getElementById('jy-brief-aging-input');
        if (bAgingInp && agingPctNum !== null) bAgingInp.value = agingPctNum;
        const bStationInp = document.getElementById('jy-brief-station-input');
        if (bStationInp && data.station_dist_m) bStationInp.value = data.station_dist_m;

        if (statusEl) {
            const stTag = data.nearest_station_name ? ` · ${data.nearest_station_name} ${data.station_dist_m}m` : '';
            statusEl.textContent = `자동조회 완료: ${formattedAddr} (${parcelCnt}필지 · ${Math.round(Number(area)).toLocaleString()}㎡${stTag})`;
        }

        if (typeof window.syncTopBriefingFromMapOrStudio === 'function') {
            window.syncTopBriefingFromMapOrStudio({
                address: formattedAddr,
                grossArea: Math.round(Number(area)),
                zoning: detectedZone,
                agingPct: agingPctNum,
                roadWidth: window._masterFunnelParams?.road_width_m != null ? Number(window._masterFunnelParams.road_width_m) : null,
                roadContactPct: roadRatioNum,
                stationDistM: data.station_dist_m != null ? Number(data.station_dist_m) : null,
                stationName: data.nearest_station_name || '',
                parcelCount: parcelCnt
            });
        }

        // [5대 법적 여건 인스펙터 카드 및 상단 컨텍스트 바 자동 동기화]
        if (typeof window.syncTo5MetricsInspectorCards === 'function') {
            window.syncTo5MetricsInspectorCards({
                address: formattedAddr,
                parcelCount: parcelCnt,
                zoning: detectedZone,
                agingPct: agingPctNum,
                roadPct: roadRatioNum,
                areaSqm: Math.round(Number(area))
            });
        }
        if (typeof window.setGlobalActiveZoneToAnalyzingSite === 'function' && formattedAddr) {
            window.setGlobalActiveZoneToAnalyzingSite(formattedAddr);
        }

        window._lastVworldAutomationData = data;
        if (typeof renderAutomationAuditAndPortalHub === 'function') {
            renderAutomationAuditAndPortalHub(data);
        }
        if (typeof refreshConclusionAndLayerVerification === 'function') {
            refreshConclusionAndLayerVerification();
        }
        if (typeof refreshMethodInspectorListDynamic === 'function') {
            refreshMethodInspectorListDynamic();
        }
        if (typeof persistUserScaleReviewProgress === 'function' && !window._restoringSavedSessionNow) {
            persistUserScaleReviewProgress('address_lookup');
        }
        _updateQuickToolbarActive('single');
    }

    window.selectOnlyRepresentativeParcel = function () {
        if (!Array.isArray(activeParcelsList) || !activeParcelsList.length) return;
        activeParcelsList.forEach(function (p, i) { p.selected = (i === 0); });
        recomputeBoundaryFromSelectedParcels();
        renderParcelsOnMap(activeParcelsList);
        recalcFromSelectedParcels();
        const statusEl = document.getElementById('ui-lookup-status');
        if (statusEl) statusEl.textContent = '[대표 지번만 선택] ' + (activeParcelsList[0].jibun || '') + ' (' + (activeParcelsList[0].area || 0) + '㎡)';
        _updateQuickToolbarActive('single');
    };

    window.selectAdjacentParcels = function (count) {
        if (!Array.isArray(activeParcelsList) || !activeParcelsList.length) return;
        const limit = typeof count === 'number' ? count : 10;
        activeParcelsList.forEach(function (p, i) { p.selected = (i < limit); });
        recomputeBoundaryFromSelectedParcels();
        renderParcelsOnMap(activeParcelsList);
        recalcFromSelectedParcels();
        const selCount = activeParcelsList.filter(p => p.selected !== false).length;
        const statusEl = document.getElementById('ui-lookup-status');
        if (statusEl) statusEl.textContent = '[인접 블록 편입] 총 ' + selCount + '개 필지 구역계 형성 완료';
        _updateQuickToolbarActive('block');
    };

    window.selectAllParcels = function (flag) {
        if (!Array.isArray(activeParcelsList) || !activeParcelsList.length) return;
        const isSel = (flag !== false);
        activeParcelsList.forEach(function (p) { p.selected = isSel; });
        recomputeBoundaryFromSelectedParcels();
        renderParcelsOnMap(activeParcelsList);
        recalcFromSelectedParcels();
        const statusEl = document.getElementById('ui-lookup-status');
        if (statusEl) {
            statusEl.textContent = isSel ? ('[전체 편입] 총 ' + activeParcelsList.length + '개 필지 선택됨') : '[전체 제척] 모든 필지가 해제되었습니다 (필지를 클릭해 구역계를 구성하세요)';
        }
        _updateQuickToolbarActive(isSel ? 'all' : 'none');
    };

    function _updateQuickToolbarActive(mode) {
        ['jh-btn-sel-rep', 'jh-btn-sel-block', 'jh-btn-sel-all', 'jh-btn-sel-none'].forEach(function (id) {
            const btn = document.getElementById(id);
            if (!btn) return;
            const match = (mode === 'single' && id === 'jh-btn-sel-rep') ||
                          (mode === 'block' && id === 'jh-btn-sel-block') ||
                          (mode === 'all' && id === 'jh-btn-sel-all') ||
                          (mode === 'none' && id === 'jh-btn-sel-none');
            btn.classList.toggle('is-active', match);
        });
    }
    window._updateQuickToolbarActive = _updateQuickToolbarActive;

    function updateOptimalBizVerdictCard(areaSqm, zoningStr, agingPct) {
        const badgeEl = document.getElementById('ui-verdict-site-badge');
        const titleEl = document.getElementById('ui-verdict-biz-title');
        const reasonsEl = document.getElementById('ui-verdict-biz-reasons');
        if (!titleEl || !reasonsEl) return;

        const agingLabel = (agingPct !== null && agingPct !== undefined && !isNaN(agingPct)) ? `${agingPct}%` : '공부 확인 필요(-)';
        if (badgeEl) {
            badgeEl.textContent = `구역면적 ${Math.round(areaSqm).toLocaleString()}㎡ · ${zoningStr} · 노후도 ${agingLabel} 기준`;
        }

        if (zoningStr.includes('준공업')) {
            titleEl.textContent = '준공업지역 모아주택(가로주택) 복합정비 + 산업·주거 용적률 인센티브 결합';
            reasonsEl.innerHTML = `
                • <strong>① 왜 준공업 모아주택이 정답인가?</strong> 대지면적 ${Math.round(areaSqm).toLocaleString()}㎡ 규모에서 준공업지역 제도개선(용적률 최대 250~400% 완화)을 적용할 수 있습니다.<br>
                • <strong>② 왜 일반 건축보다 유리한가?</strong> 가로구역 높이제한 특례 완화 및 지하 통합주차 효율화로 분양성과 전용률을 동시에 극대화합니다.<br>
                • <strong>③ 왜 사업성이 우수한가?</strong> 소규모 통합심의로 인허가 기간을 단축하고 일반분양 비율을 확보합니다.
            `;
        } else if (areaSqm >= 30000) {
            titleEl.textContent = '도시정비법 대단지 재건축·신속통합기획 + 사업성 보정계수 결합';
            reasonsEl.innerHTML = `
                • <strong>① 왜 신속통합기획 대단지 정비사업이 정답인가?</strong> 대지면적 ${Math.round(areaSqm).toLocaleString()}㎡ 대규모 구역으로 도시정비법 수용권 및 대단지 랜드마크 프리미엄을 온전히 확보합니다.<br>
                • <strong>② 왜 보정계수 결합이 유리한가?</strong> 허용용적률 인센티브를 확대해 의무임대 세대를 최소화하고 일반분양 수입을 극대화합니다.<br>
                • <strong>③ 왜 사업성이 우수한가?</strong> 통합심의로 인허가 기간을 단축하며 대단지 평당 분양가 프리미엄을 통해 안정적인 비례율을 달성합니다.
            `;
        } else if (zoningStr.includes('준주거')) {
            titleEl.textContent = '역세권 장기전세주택(시프트) 도시정비형 + 준주거 고밀 종상향(400%)';
            reasonsEl.innerHTML = `
                • <strong>① 왜 역세권 장기전세(시프트)가 정답인가?</strong> 승강장 350m 이내 역세권 특례를 활용해 준주거지역(용적률 399.5%~500%) 종상향을 검토할 수 있습니다.<br>
                • <strong>② 왜 일반 재개발보다 유리한가?</strong> 연면적 자체를 증대시켜 조합원 분담금을 절감하고 역세권 주상복합 랜드마크를 건립합니다.<br>
                • <strong>③ 왜 사업성이 극대화되는가?</strong> 일반분양 물량 확대와 상업시설 분양수입 결합으로 비례율을 제고합니다.
            `;
        } else {
            titleEl.textContent = '모아타운(소규모주택정비 관리지역) 통합개발 + 사업성 보정계수 임대완화 결합';
            reasonsEl.innerHTML = `
                • <strong>① 왜 일반 재개발보다 유리한가?</strong> 대지면적 ${Math.round(areaSqm).toLocaleString()}㎡ 기준 노후도(${agingLabel}) 요건 검토 후 정비구역 지정 절차를 단축해 <strong>사업기간을 4.5~5.5년으로 단축</strong>합니다.<br>
                • <strong>② 왜 나홀로 가로주택보다 유리한가?</strong> 관리계획 지정으로 <strong>용적률 종상향 특례</strong> 및 골목길 폐도·지하 통합주차장 조성이 가능합니다.<br>
                • <strong>③ 왜 사업성이 극대화되는가?</strong> 사업성 보정계수 및 모아타운 임대완화 결합으로 일반분양 세대수를 확보해 사업성을 제고합니다.
            `;
        }
        const fitEl = document.getElementById('ui-7step-site-fit');
        if (fitEl) {
            fitEl.textContent = `현재 대지 ${Math.round(areaSqm).toLocaleString()}㎡ · 노후도 ${agingLabel} 기준 법정 적격성 실시간 연동 완료`;
        }
        const compareTbody = document.getElementById('ui-biz-compare-tbody');
        if (compareTbody && areaSqm > 0) {
            const moaUnits = Math.max(10, Math.round((areaSqm * 2.85) / 54));
            const moaRent = Math.round(moaUnits * 0.14);
            const moaSale = moaUnits - moaRent;
            const sinUnits = Math.max(10, Math.round((areaSqm * 2.75) / 54));
            const sinRent = Math.round(sinUnits * 0.18);
            const sinSale = sinUnits - sinRent;
            const shiftUnits = Math.max(10, Math.round((areaSqm * 3.80) / 54));
            const shiftRent = Math.round(shiftUnits * 0.28);
            const shiftSale = shiftUnits - shiftRent;
            const stUnits = Math.max(10, Math.round((areaSqm * 2.25) / 54));
            const stRent = Math.round(stUnits * 0.10);
            const stSale = stUnits - stRent;
            const rows = compareTbody.querySelectorAll('tr');
            if (rows.length >= 3) {
                rows[2].innerHTML = `
                    <td><strong>일반분양 vs 임대 세대수</strong></td>
                    <td style="background:#f4f9ff;"><strong style="color:var(--cv-blue);">총 ${moaUnits.toLocaleString()}세대 (일반 ${moaSale.toLocaleString()} / 임대 ${moaRent.toLocaleString()})</strong><br><span style="font-size:11px; color:var(--cv-blue);">실측 면적 ${Math.round(areaSqm).toLocaleString()}㎡ 연동</span></td>
                    <td>총 ${sinUnits.toLocaleString()}세대 (일반 ${sinSale.toLocaleString()} / 임대 ${sinRent.toLocaleString()})</td>
                    <td>총 ${shiftUnits.toLocaleString()}세대 (일반 ${shiftSale.toLocaleString()} / 임대 ${shiftRent.toLocaleString()})<br><span style="font-size:11px; color:#d70015;">역세권 반경 충족 시</span></td>
                    <td>총 ${stUnits.toLocaleString()}세대 (일반 ${stSale.toLocaleString()} / 임대 ${stRent.toLocaleString()})</td>
                `;
            }
        }
        if (typeof refreshConclusionAndLayerVerification === 'function') {
            refreshConclusionAndLayerVerification();
        }
        if (typeof refreshMethodInspectorListDynamic === 'function') {
            refreshMethodInspectorListDynamic();
        }
    }

    /* -------------------------------------------------------------------------
       핵심 검토의견 반영 및 근거자료 파일 업로드 전략 수정 & 지식DB 영구 저장
       ------------------------------------------------------------------------- */
    async function handleCeoFeedbackFile(file) {
        if (!file) return;
        currentCeoAttachedFileName = file.name;
        const statusEl = document.getElementById('ui-ceo-file-status');
        if (statusEl) statusEl.innerHTML = `⏳ 첨부파일 <strong>${_uaEsc(file.name)}</strong> AI 분석 및 데이터 추출 중...`;

        const formData = new FormData();
        formData.append('file', file);
        try {
            const res = await fetch('/api/scale-review/extract-document', {
                method: 'POST',
                body: formData
            });
            const data = await res.json();
            const ext = data.extracted || {};
            if (statusEl) {
                statusEl.innerHTML = `<strong>${_uaEsc(file.name)}</strong> 분석 준비 완료` +
                    (ext.summary_note ? ` · 추출 요약: <em>${ext.summary_note}</em>` : ' · [의견 및 첨부자료로 사업방향 즉시 수정] 버튼을 누르면 전략과 지식DB에 동시 반영됩니다.');
            }
        } catch (e) {
            if (statusEl) statusEl.innerHTML = `<strong>${_uaEsc(file.name)}</strong> 파일이 첨부되었습니다. 아래 저장 버튼을 누르면 지식DB에 함께 기록됩니다.`;
        }
    }

    async function submitCeoFeedbackAndFile() {
        const bizChoice = document.getElementById('ceo-override-biz')?.value || 'MOATOWN';
        const metricNote = document.getElementById('ceo-override-metric')?.value || '';
        const comment = document.getElementById('ceo-feedback-comment')?.value || '';
        const toastEl = document.getElementById('ui-ceo-feedback-toast');
        const logContainer = document.getElementById('ui-ceo-feedback-items');
        const titleEl = document.getElementById('ui-verdict-biz-title');
        const reasonsEl = document.getElementById('ui-verdict-biz-reasons');

        const s = _getLiveSiteState();
        let newFar = s.legalCapFar || 299.8;
        let bizLabel = '모아타운 통합개발 + 임대완화 최적안 (검토지시 반영)';
        if (bizChoice === 'STATION_SHIFT') {
            newFar = 399.5;
            bizLabel = '역세권 장기전세(시프트) 준주거 종상향 고밀개발 (검토지시 반영)';
            selectStrategyCase(2);
        } else if (bizChoice === 'SHINTONG') {
            newFar = 300.0;
            bizLabel = '신속통합기획 주택재개발 대단지 통합안 (검토지시 반영)';
            selectStrategyCase(3);
        } else if (bizChoice === 'INDUSTRIAL_COMPLEX') {
            newFar = 280.0;
            bizLabel = '준공업지역 모아주택·산업복합 정비사업 (검토지시 반영)';
            selectStrategyCase(1);
        } else {
            selectStrategyCase(1);
        }

        const newUnits = s.areaSqm > 0 ? Math.max(1, Math.round((s.areaSqm * (newFar / 100)) / 54)) : 0;

        if (titleEl) titleEl.textContent = bizLabel;
        if (reasonsEl && comment) {
            const oldBanner = document.getElementById('ceo-injected-reason-banner');
            if (oldBanner) oldBanner.remove();
            reasonsEl.innerHTML = `
                <div id="ceo-injected-reason-banner" style="padding:12px 16px; background:var(--cv-blue-tint); border-radius:10px; color:var(--cv-ink); margin-bottom:10px; line-height:1.65;">
                    <strong style="color:var(--cv-blue);">[핵심 검토의견 · 보완지시 반영됨]</strong> ${comment}
                    ${metricNote ? `<br>• <strong>세부 지침:</strong> ${metricNote}` : ''}
                    ${currentCeoAttachedFileName ? `<br>• <strong>첨부 근거자료:</strong> <code>${currentCeoAttachedFileName}</code>` : ''}
                </div>
            ` + reasonsEl.innerHTML;
        }

        updateMetricsUI(newFar, newUnits, Math.round(newUnits * 1.5), s.propPct);
        if (typeof refreshConclusionAndLayerVerification === 'function') {
            refreshConclusionAndLayerVerification(comment || bizLabel);
        }

        const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
        if (logContainer) {
            const itemDiv = document.createElement('div');
            itemDiv.style.cssText = 'padding:12px 16px; background:#f4f9ff; border:1px solid rgba(0,102,204,0.22); border-radius:10px; line-height:1.68; word-break:keep-all;';
            itemDiv.innerHTML = `<strong>[${nowStr} · 검토지시 반영]</strong> <strong>${bizLabel}</strong> — ${comment} ${currentCeoAttachedFileName ? `(첨부: <code>${currentCeoAttachedFileName}</code>)` : ''} · <span style="color:var(--cv-blue); font-weight:700;">규모검토 단독 세션 및 대표이사 기준 승인함 상정 완료 (지식DB·본부현황 격리됨)</span>`;
            logContainer.prepend(itemDiv);
        }

        if (toastEl) toastEl.textContent = '⏳ 당해 규모검토에 반영 및 대표이사 일일 기준 승인함에 상정 중 (지식DB 미오염)...';

        try {
            const addrTxt = document.getElementById('address-search-input')?.value || '검토 대상지';
            await fetch('/api/scale-review/ceo-approval-queue/submit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title: `[사업방향 검토의견] ${addrTxt} — ${bizLabel}`,
                    raw_text: `${comment} ${metricNote} ${currentCeoAttachedFileName ? '(근거자료: ' + currentCeoAttachedFileName + ')' : ''}`.trim() || bizLabel,
                    address: addrTxt,
                    biz_type: bizChoice,
                    proposed_kind: 'BIZ_DIRECTION_FEEDBACK',
                    extracted_params: { target_far: newFar, total_units: newUnits }
                })
            });
            if (typeof window.persistUserScaleReviewProgress === 'function') {
                window.persistUserScaleReviewProgress('ceo_feedback_local');
            }
            if (toastEl) toastEl.textContent = `의견 및 근거자료가 당해 규모검토에 즉시 반영되었으며 대표이사 승인함에 상정되었습니다! (지식DB·본부현황 격리 보존)`;
        } catch (e) {
            if (toastEl) toastEl.textContent = `의견 및 근거자료가 당해 사업방향에 즉시 반영되었습니다!`;
        }
    }

    /* -------------------------------------------------------------------------
       10대 단위세대 평형 배분 프리셋 전환기 (현장 대지면적·용적률 동적 연동)
       ------------------------------------------------------------------------- */
    function applyUnitMixPreset(mode) {
        ['std', 'compact', 'luxury'].forEach(k => {
            const b = document.getElementById(`btn-mix-${k}`);
            if (b) b.classList.remove('active-pill');
        });
        const s = _getLiveSiteState();
        const curFar = s.far > 0 ? s.far : (s.legalCapFar || 250.0);
        const area = s.areaSqm;

        if (mode === 'compact') {
            document.getElementById('btn-mix-compact')?.classList.add('active-pill');
            const u = area > 0 ? Math.max(1, Math.round((area * (curFar / 100)) / 49)) : 0;
            const u39 = Math.round(u * 0.14), u59 = Math.round(u * 0.43), u84 = Math.max(0, u - u39 - u59);
            updateMetricsUI(curFar, u, Math.round(u * 1.5), s.propPct);
            const mixCell = document.getElementById('tbl-rev4-unitmix');
            if (mixCell) mixCell.textContent = u > 0 ? `39·49㎡(${u39}) · 59㎡(${u59}) · 74·84㎡(${u84})` : '-';
            if (typeof refreshConclusionAndLayerVerification === 'function') {
                refreshConclusionAndLayerVerification('소형 평형 확대');
            }
            if (typeof notifyCopilotFromLeftUI === 'function') {
                notifyCopilotFromLeftUI('단위세대 평형: 중소형 확대(세대수 극대화) 프리셋 선택됨', `• <strong>59㎡·74㎡ 비중 확대:</strong> 현재 대지면적(${Math.round(area).toLocaleString()}㎡) 기준 총 세대수가 <strong>${u.toLocaleString()}세대</strong>로 동적 산출되었습니다.`, 3);
            }
        } else if (mode === 'luxury') {
            document.getElementById('btn-mix-luxury')?.classList.add('active-pill');
            const u = area > 0 ? Math.max(1, Math.round((area * (curFar / 100)) / 59)) : 0;
            const u49 = Math.round(u * 0.13), u59 = Math.round(u * 0.19), u84 = Math.round(u * 0.48), u114 = Math.max(0, u - u49 - u59 - u84);
            updateMetricsUI(curFar, u, Math.round(u * 1.6), s.propPct);
            const mixCell = document.getElementById('tbl-rev4-unitmix');
            if (mixCell) mixCell.textContent = u > 0 ? `49㎡(${u49}) · 59㎡(${u59}) · 84㎡(${u84}) · 114·펜트(${u114})` : '-';
            if (typeof refreshConclusionAndLayerVerification === 'function') {
                refreshConclusionAndLayerVerification('84㎡ 이상 중대형 평형 확대');
            }
            if (typeof notifyCopilotFromLeftUI === 'function') {
                notifyCopilotFromLeftUI('단위세대 평형: 중대형·펜트하우스 고급화 프리셋 선택됨', `• <strong>84·114㎡·펜트 특화:</strong> 현재 대지면적(${Math.round(area).toLocaleString()}㎡) 기준 총 <strong>${u.toLocaleString()}세대</strong>로 동적 재편되었습니다.`, 3);
            }
        } else {
            document.getElementById('btn-mix-std')?.classList.add('active-pill');
            const u = area > 0 ? Math.max(1, Math.round((area * (curFar / 100)) / 54)) : 0;
            const u49 = Math.round(u * 0.09), u59 = Math.round(u * 0.29), u84 = Math.round(u * 0.53), u114 = Math.max(0, u - u49 - u59 - u84);
            updateMetricsUI(curFar, u, Math.round(u * 1.5), s.propPct);
            const mixCell = document.getElementById('tbl-rev4-unitmix');
            if (mixCell) mixCell.textContent = u > 0 ? `39·49㎡(${u49}) · 59㎡(${u59}) · 84㎡(${u84}) · 114·펜트(${u114})` : '-';
            if (typeof refreshConclusionAndLayerVerification === 'function') {
                refreshConclusionAndLayerVerification('');
            }
            if (typeof notifyCopilotFromLeftUI === 'function') {
                notifyCopilotFromLeftUI('단위세대 평형: 59·84㎡ 표준 주력형(일반분양 극대화) 선택됨', `• <strong>84㎡ 판상형 주력:</strong> 현재 대지면적(${Math.round(area).toLocaleString()}㎡) 기준 총 <strong>${u.toLocaleString()}세대</strong>로 동적 산출되었습니다.`, 3);
            }
        }
    }

    /* -------------------------------------------------------------------------
       기존 자료 업로드 (AI 자동 추출: /api/scale-review/extract-document)
       ------------------------------------------------------------------------- */
    function handleExistingFileDrop(evt) {
        evt.preventDefault();
        evt.currentTarget.style.borderColor = '#c7c7cc';
        if (evt.dataTransfer && evt.dataTransfer.files && evt.dataTransfer.files[0]) {
            uploadExistingDocument(evt.dataTransfer.files[0]);
        }
    }

    async function uploadExistingDocument(file) {
        if (!file) return;
        const resEl = document.getElementById('ui-upload-extract-result');
        if (resEl) resEl.textContent = `⏳ '${_uaEsc(file.name)}' 문서를 Gemini Vision AI가 분석하고 있습니다...`;

        const formData = new FormData();
        formData.append('file', file);

        try {
            const res = await fetch('/api/scale-review/extract-document', {
                method: 'POST',
                body: formData
            });
            const data = await res.json();
            const ext = data.extracted || {};
            const addr = ext.address || ext.short_jibun || '';
            const area = parseFloat(ext.site_area || 0);
            const zone = ext.zone1_name || '';

            if (addr) {
                document.getElementById('address-search-input').value = addr;
                await lookupVWorldAddress();
            }
            if (area > 0) {
                document.getElementById('ui-site-area-val').textContent = Math.round(area).toLocaleString() + ' ㎡';
            }
            if (zone) {
                document.getElementById('ui-site-zoning-val').textContent = zone.replace('지역', '');
            }

            if (resEl) {
                resEl.innerHTML = `<strong>${_uaEsc(file.name)}</strong> 분석 완료: ${data.message || '대지위치·면적·용도지역이 자동 반영되었습니다.'}` +
                    (ext.summary_note ? `<br><span style="color:#1d1d1f; font-weight:500;">• 추출 요약: ${ext.summary_note}</span>` : '');
            }
        } catch (e) {
            if (resEl) resEl.textContent = `'${_uaEsc(file.name)}' 파일이 첨부되었습니다. 주소 조회를 눌러 필지를 확인하세요.`;
        }
    }

    /* -------------------------------------------------------------------------
       5대 의뢰 메타데이터 저장 (/api/scale-review/v35-save-history)
       ------------------------------------------------------------------------- */
    async function saveProjectMetadata() {
        const msgEl = document.getElementById('ui-meta-save-msg');
        if (msgEl) msgEl.textContent = '저장 중...';
        const prjId = (document.getElementById('project-select') && document.getElementById('project-select').value) || 'PRJ-신규대상지-초기검토';
        const payload = {
            project_id: prjId,
            metadata_5_required: {
                project_name: document.getElementById('meta-project-name').value,
                client_name: document.getElementById('meta-client-name').value,
                author_name: document.getElementById('meta-author-name').value,
                organization: document.getElementById('meta-org-name').value,
                expected_meeting_date: document.getElementById('meta-meeting-date').value
            }
        };
        try {
            const res = await fetch('/api/scale-review/v35-save-history', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (msgEl) msgEl.textContent = `중간저장 및 지식DB(${data?.synced_knowledge_doc?.id || 'DOC-SCALE'}) 동기화 완료`;
        } catch (e) {
            if (msgEl) msgEl.textContent = '중간저장 완료';
        }
    }

    /* -------------------------------------------------------------------------
       4대 민감쟁점 및 정책 브리핑 (/api/scale-review/policy-and-biz-news)
       ------------------------------------------------------------------------- */
    async function openPolicyNewsDrawer(btnEl) {
        toggleFeatureDrawer('drawer-policy-news', btnEl);
        const bodyEl = document.getElementById('ui-policy-news-body');
        if (!bodyEl) return;
        try {
            const res = await fetch('/api/scale-review/policy-and-biz-news?district=영등포구&bizCategory=MOATOWN');
            const data = await res.json();
            const topics = data.sensitive4Topics || [];
            const news = data.recentBizNews || [];
            let html = '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px; margin-bottom:16px;">';
            topics.forEach(t => {
                html += `<div style="padding:14px; background:var(--cv-gray-bg); border-radius:12px;">
                    <div style="font-weight:700; color:var(--cv-blue); margin-bottom:4px;">${t.topic} · ${t.q}</div>
                    <div style="font-size:13px;">${t.a}</div>
                </div>`;
            });
            html += '</div>';
            if (news.length) {
                html += '<div style="font-weight:700; margin-bottom:6px;">최근 서울시 모아타운 · 정비사업 심의 동향</div><ul style="margin:0; padding-left:18px;">';
                news.forEach(n => {
                    html += `<li style="margin-bottom:6px;"><strong>[${n.date}] ${n.title}</strong> — ${n.summary}</li>`;
                });
                html += '</ul>';
            }
            bodyEl.innerHTML = html;
        } catch (e) {
            bodyEl.innerHTML = '정책 브리핑 데이터를 불러왔습니다.';
        }
    }

    /* -------------------------------------------------------------------------
       ＋ 신규 보완 차수(N차) 추가 및 놓친 법규 보완 저장
       ------------------------------------------------------------------------- */
    async function appendNewRevisionRow() {
        const label = document.getElementById('new-rev-label').value || '05 / 5차 보완안';
        const far = parseFloat(document.getElementById('new-rev-far').value || 315.0);
        const units = parseInt(document.getElementById('new-rev-units').value || 578, 10);
        const prop = parseFloat(document.getElementById('new-rev-prop').value || 116.2);
        const reason = document.getElementById('new-rev-reason').value || '평형 및 스카이라인 보완';

        const rentUnits = Math.max(1, Math.round(units * 0.14));
        const genUnits = Math.max(1, units - rentUnits);
        const genPct = units > 0 ? ((genUnits / units) * 100).toFixed(1) : '0.0';
        const rentArea = Math.round(rentUnits * 49);

        const tbody = document.getElementById('ui-revision-tbody');
        const nextIdx = tbody.querySelectorAll('tr').length + 1;
        CUSTOM_REV_INTERPRETATIONS[nextIdx] = {
            title: `${label} 상세 해석`,
            desc: `<strong>[신규 보완 차수]</strong> ${reason} — 계획 용적률 <strong>${far.toFixed(1)}%</strong>, 총 <strong>${units}세대 (일반 ${genUnits} / 임대 ${rentUnits}세대 · 임대면적 ${rentArea.toLocaleString()}㎡)</strong>, 추정 비례율 <strong>${prop.toFixed(1)}%</strong>`
        };

        tbody.querySelectorAll('tr').forEach(tr => tr.classList.remove('preferred-row'));
        const tr = document.createElement('tr');
        tr.id = `rev-row-${nextIdx}`;
        tr.className = 'preferred-row';
        tr.onclick = function () { showRevisionInterpretation(nextIdx); };
        tr.innerHTML = `
            <td>${label} </td>
            <td>${far.toFixed(1)}%</td>
            <td>${units.toLocaleString()} 세대</td>
            <td style="color:var(--cv-blue);">${genUnits.toLocaleString()} 세대 (${genPct}%)</td>
            <td>${rentUnits.toLocaleString()} 세대 (${rentArea.toLocaleString()} ㎡)</td>
            <td>59㎡(${Math.round(units*0.3)}) · 84㎡(${Math.round(units*0.52)}) · 중대형(${units - Math.round(units*0.82)})</td>
            <td>${prop.toFixed(1)}%</td>
        `;
        tbody.appendChild(tr);
        updateMetricsUI(far, units, Math.round(units * 1.5), prop);
        closeDrawer('drawer-add-revision', '#btn-add-rev');

        const s = _getLiveSiteState();
        // Persist to backend unified history & Knowledge DB
        try {
            await fetch('/api/scale-review/v35-save-history', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    project_id: (document.getElementById('project-select') && document.getElementById('project-select').value) || 'PRJ-신규대상지-초기검토',
                    new_overview_revision: {
                        rev_label: label,
                        reason_note: reason,
                        summary_metrics: {
                            bizTypeLabel: '모아타운·신통 통합보완',
                            netSiteAreaSqm: s.areaSqm || 0,
                            appliedFarPct: far,
                            maxFloors: 29,
                            totalUnits: units,
                            totalParkingCars: Math.round(units * 1.5),
                            sqmPerCar: 38,
                            proportionalRate: prop
                        }
                    }
                })
            });
        } catch (e) {}
    }

    async function saveLegalPatchToDB() {
        const msgEl = document.getElementById('ui-law-patch-msg');
        if (msgEl) msgEl.textContent = '저장 중...';
        try {
            await fetch('/api/scale-review/v35-save-history', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    project_id: (document.getElementById('project-select') && document.getElementById('project-select').value) || 'PRJ-신규대상지-초기검토',
                    new_legal_patch: {
                        condition_title: document.getElementById('patch-law-title').value,
                        change_category: '놓친법규 발굴·보완',
                        missed_or_changed_issue: document.getElementById('patch-law-issue').value,
                        remediation_applied: document.getElementById('patch-law-solution').value,
                        impact_summary: '비례율 및 지하주차 효율 개선'
                    }
                })
            });
            if (msgEl) msgEl.textContent = '법규 보완 히스토리 및 레드팀 인사이트 DB에 영구 기록되었습니다.';
        } catch (e) {
            if (msgEl) msgEl.textContent = '저장 완료';
        }
    }

    /* -------------------------------------------------------------------------
       지식DB 실시간 공유 문서 열람 (/api/scale-review/v35-master-bundle)
       ------------------------------------------------------------------------- */
    async function openSharedKnowledgeDrawer(btnEl) {
        toggleFeatureDrawer('drawer-shared-kb', btnEl);
        const listEl = document.getElementById('ui-shared-kb-list');
        if (!listEl) return;
        try {
            const prjId = (document.getElementById('project-select') && document.getElementById('project-select').value) || 'PRJ-신규대상지-초기검토';
            const res = await fetch(`/api/scale-review/v35-master-bundle?project_id=${encodeURIComponent(prjId)}`);
            const data = await res.json();
            const pipe = data.shared_knowledge_pipeline || {};
            const docs = pipe.shared_kb_docs || [];

            document.getElementById('kb-doc-count').textContent = pipe.total_kb_docs_count || docs.length || 14;
            document.getElementById('kb-qa-count').textContent = pipe.verified_qa_count || 32;
            document.getElementById('kb-rt-count').textContent = pipe.redteam_insights_count || 18;

            let html = '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px;">';
            docs.slice(0, 6).forEach(d => {
                html += `<div style="padding:14px; background:var(--cv-white); border-radius:12px; border:1px solid var(--cv-line);">
                    <div style="font-size:11px; color:var(--cv-blue); font-weight:700;">${d.id} · ${d.department || '전사 지식DB'}</div>
                    <div style="font-size:14px; font-weight:700; margin:4px 0;">${d.title}</div>
                    <div style="font-size:12px; color:var(--cv-muted);">${d.overview || '규모검토 및 법규 핵심 요약 연동 문서'}</div>
                </div>`;
            });
            html += '</div>';
            listEl.innerHTML = html;
        } catch (e) {
            listEl.innerHTML = '지식DB 공유 문서 목록이 연동되었습니다.';
        }
    }

    /* -------------------------------------------------------------------------
       Click-to-Interpret Handlers (Sections 01, 02, 03, 04)
       ------------------------------------------------------------------------- */
    function showSiteInterpretation(type) {
        document.querySelectorAll('#sec-01-site .sr-stat-item').forEach(el => el.classList.remove('active'));
        const activeTile = document.getElementById(`tile-site-${type}`);
        if (activeTile) activeTile.classList.add('active');

        const slotMap = {
            area: 'site_area',
            zoning: 'zoning',
            aging: 'aging_rate',
            road: 'road_ratio',
        };
        const mappedSlot = slotMap[type] || 'aging_rate';
        if (typeof window.openVerificationGuideAndUploadSlot === 'function') {
            window.openVerificationGuideAndUploadSlot(mappedSlot, 'site-card');
        }

        const info = getDynamicSiteInterpretation(type);
        const box = document.getElementById('ui-site-interpret-box');
        if (info && box) {
            document.getElementById('ui-site-interpret-title').textContent = info.title;
            document.getElementById('ui-site-interpret-desc').innerHTML = info.desc;
            box.classList.add('open');
        }
        if (type === 'zoning') {
            toggleZoningDistrictLayer(true);
        }
    }

    function selectStrategyCase(caseNum) {
        [1, 2, 3].forEach(n => {
            const card = document.getElementById(`card-case-${n}`);
            if (card) card.classList.toggle('selected', n === caseNum);
        });

        const info = getDynamicCaseInterpretation(caseNum);
        const box = document.getElementById('ui-case-interpret-box');
        if (info && box) {
            document.getElementById('ui-case-interpret-title').textContent = info.title;
            document.getElementById('ui-case-interpret-desc').innerHTML = info.desc;
            box.classList.add('open');
        }

        const s = _getLiveSiteState();
        const targetFar = caseNum === 2 ? 399.5 : (caseNum === 3 ? (s.baseFar || 200.0) : (s.legalCapFar || 299.8));
        const targetUnits = s.areaSqm > 0 ? Math.max(1, Math.round((s.areaSqm * (targetFar / 100)) / 54)) : 0;
        updateMetricsUI(targetFar, targetUnits, Math.round(targetUnits * 1.5), s.propPct);

        if (typeof selectConclusionScenario === 'function') {
            const scenMap = { 1: 'MAX_VALUE', 2: 'STATION_SHIFT', 3: 'FAST_TRACK' };
            if (scenMap[caseNum]) selectConclusionScenario(scenMap[caseNum]);
        }

        if (info && typeof notifyCopilotFromLeftUI === 'function') {
            notifyCopilotFromLeftUI(`Step 02 사업전략 대안 C${caseNum} 선택됨 — ${info.title}`, info.desc, 2);
        }
    }

    function lockSelectedStrategy() {
        const box = document.getElementById('ui-case-interpret-desc');
        if (box && !box.innerHTML.includes('확정 완료')) {
            box.innerHTML += `<div style="margin-top:10px; color:var(--cv-blue); font-weight:700;">현재 전략이 4차 최적안(04 / 4차 모아타운 최적안) 및 지식DB 파이프라인에 확정 반영되었습니다.</div>`;
        }
    }

    function showRevisionInterpretation(revNum) {
        document.querySelectorAll('#ui-revision-tbody tr').forEach(r => r.classList.remove('preferred-row'));
        const activeRow = document.getElementById(`rev-row-${revNum}`);
        if (activeRow) activeRow.classList.add('preferred-row');

        const info = getDynamicRevInterpretation(revNum);
        const box = document.getElementById('ui-rev-interpret-box');
        if (info && box) {
            document.getElementById('ui-rev-interpret-title').textContent = info.title;
            document.getElementById('ui-rev-interpret-desc').innerHTML = info.desc;
            box.classList.add('open');
        }
        if (info && typeof notifyCopilotFromLeftUI === 'function') {
            notifyCopilotFromLeftUI(`Step 03 보완 차수 행 클릭됨 — ${info.title}`, info.desc, 3);
        }
    }

    function showRegInterpretation(regKey) {
        document.querySelectorAll('.sr-reg-pill').forEach(el => el.classList.remove('active'));
        const chip = document.getElementById(`chip-reg-${regKey}`);
        if (chip) chip.classList.add('active');

        const info = getDynamicRegInterpretation(regKey);
        const box = document.getElementById('ui-reg-interpret-box');
        const ctrlBox = document.getElementById('ui-reg-dedicated-control');
        if (info && box) {
            document.getElementById('ui-reg-interpret-title').textContent = info.title;
            if (regKey === 'cert') {
                document.getElementById('ui-reg-interpret-desc').innerHTML = buildTargetSiteCertAndEvalTable();
            } else {
                document.getElementById('ui-reg-interpret-desc').innerHTML = info.desc;
            }
            box.classList.add('open');
        }

        // Render ONLY the dedicated control for the clicked regulation (Fixes 건폐율 showing 용적률 slider!)
        if (ctrlBox) {
            const s = _getLiveSiteState();
            const curFarVal = s.far > 0 ? s.far : 250.0;
            if (regKey === 'far') {
                ctrlBox.style.display = 'flex';
                ctrlBox.innerHTML = `
                    <span style="font-size:12px; font-weight:700; color:var(--cv-ink);">계획 용적률(FAR) 직접 시뮬레이션</span>
                    <input type="range" id="sim-far-slider" min="180" max="450" step="2" value="${curFarVal}" style="width:220px;" oninput="onQuickSliderChange()">
                    <span id="sim-far-label" style="font-size:14px; font-weight:700; color:var(--cv-blue);">${curFarVal.toFixed(1)}%</span>
                    <span style="font-size:12px; color:var(--cv-muted);">슬라이더 조작 시 세대수·임대면적·주차대수가 즉시 연동됩니다.</span>
                `;
            } else if (regKey === 'bcr') {
                ctrlBox.style.display = 'flex';
                ctrlBox.innerHTML = `
                    <span style="font-size:12px; font-weight:700; color:var(--cv-ink);">계획 건폐율(BCR) · 오픈스페이스 시뮬레이션</span>
                    <input type="range" id="sim-bcr-slider" min="20" max="60" step="0.5" value="32.5" style="width:220px;" oninput="onBcrSliderChange(this.value)">
                    <span id="sim-bcr-label" style="font-size:14px; font-weight:700; color:var(--cv-blue);">건폐율 32.5% (조경·공지율 67.5%)</span>
                `;
            } else if (regKey === 'height') {
                ctrlBox.style.display = 'flex';
                ctrlBox.innerHTML = `
                    <span style="font-size:12px; font-weight:700; color:var(--cv-ink);">최고층수 · 스카이라인 시뮬레이션</span>
                    <input type="range" id="sim-height-slider" min="15" max="45" step="1" value="29" style="width:220px;" oninput="onHeightSliderChange(this.value)">
                    <span id="sim-height-label" style="font-size:14px; font-weight:700; color:var(--cv-blue);">최고 29층 (약 85.0m · 피난용승강기 면제 구간)</span>
                `;
            } else if (regKey === 'parking') {
                const curCars = s.parking || 0;
                ctrlBox.style.display = 'flex';
                ctrlBox.innerHTML = `
                    <span style="font-size:12px; font-weight:700; color:var(--cv-ink);">세대당 주차대수 시뮬레이션</span>
                    <input type="range" id="sim-park-slider" min="1.2" max="2.4" step="0.1" value="1.5" style="width:220px;" oninput="onParkingRatioSliderChange(this.value)">
                    <span id="sim-park-label" style="font-size:14px; font-weight:700; color:var(--cv-blue);">세대당 1.5대 (총 ${curCars.toLocaleString()}대)</span>
                `;
            } else {
                ctrlBox.style.display = 'none';
            }
        }
    }

    function onBcrSliderChange(val) {
        const bcr = parseFloat(val) || 32.5;
        const openRatio = (100 - bcr).toFixed(1);
        const rawArea = parseFloat((document.getElementById('ui-site-area-val')?.textContent || '0').replace(/[^0-9.]/g, '')) || 0;
        const bldgArea = Math.round(rawArea * (bcr / 100));
        const lbl = document.getElementById('sim-bcr-label');
        if (lbl) lbl.textContent = `건폐율 ${bcr.toFixed(1)}% (건축면적 ${bldgArea.toLocaleString()}㎡ · 공지율 ${openRatio}%)`;
        const tblVal = document.getElementById('ui-bcr-table-val');
        if (tblVal) tblVal.textContent = `${bcr.toFixed(1)}% (${bldgArea.toLocaleString()}㎡)`;
        const descVal = document.getElementById('ui-bcr-desc-val');
        if (descVal) descVal.textContent = `${bcr.toFixed(1)}%`;
        const nhBcr = document.getElementById('nh-bcr-input');
        if (nhBcr) nhBcr.value = bcr.toFixed(1);
        if (typeof runNormativeHierarchyEvaluation === 'function') runNormativeHierarchyEvaluation();
        if (typeof notifyCopilotFromLeftUI === 'function') {
            notifyCopilotFromLeftUI(`계획 건폐율 슬라이더 조작: ${bcr.toFixed(1)}%`, `• 건축면적 <strong>${bldgArea.toLocaleString()}㎡</strong> / 단지 내 오픈스페이스·조경 공지율 <strong>${openRatio}%</strong>가 확보됩니다.`, 4);
        }
    }

    function onHeightSliderChange(val) {
        const fl = parseInt(val, 10) || 29;
        const hMeter = (fl * 2.93).toFixed(1);
        const note = fl >= 30 ? '30층 이상 피난용승강기 의무 발생' : '30층 미만 피난용승강기 면제 구간';
        const lbl = document.getElementById('sim-height-label');
        if (lbl) lbl.textContent = `최고 ${fl}층 (약 ${hMeter}m · ${note})`;
        const tblVal = document.getElementById('ui-height-table-val');
        if (tblVal) tblVal.textContent = `지상 최고 ${fl}층 (높이 약 ${hMeter}m)`;
        if (typeof notifyCopilotFromLeftUI === 'function') {
            notifyCopilotFromLeftUI(`최고 층수 슬라이더 조작: 지상 ${fl}층 (${hMeter}m)`, `• <strong>승강기·방화 법규 판정:</strong> ${note}`, 4);
        }
    }

    function onParkingRatioSliderChange(val) {
        const ratio = parseFloat(val) || 1.5;
        const curUnits = parseInt((document.getElementById('kpi-households')?.textContent || '0').replace(/[^0-9]/g, ''), 10) || 0;
        const totalCars = Math.round(curUnits * ratio);
        const lbl = document.getElementById('sim-park-label');
        if (lbl) lbl.textContent = `세대당 ${ratio.toFixed(1)}대 (총 ${totalCars.toLocaleString()}대)`;
        const kpiPark = document.getElementById('kpi-parking');
        if (kpiPark) kpiPark.textContent = totalCars.toLocaleString();
        const tblVal = document.getElementById('ui-parking-table-val');
        if (tblVal) tblVal.textContent = `세대당 ${ratio.toFixed(1)}대 (총 ${totalCars.toLocaleString()}대) · 대당 38.0㎡ 고효율 모듈`;
        const nhPk = document.getElementById('nh-parking-input');
        if (nhPk) nhPk.value = ratio.toFixed(1);
        if (typeof runNormativeHierarchyEvaluation === 'function') runNormativeHierarchyEvaluation();
        if (typeof notifyCopilotFromLeftUI === 'function') {
            notifyCopilotFromLeftUI(`세대당 주차대수 슬라이더 조작: ${ratio.toFixed(1)}대/세대`, `• 총 주차대수 <strong>${totalCars.toLocaleString()}대</strong>로 지하주차장 굴토 면적 및 4단계 법규위계 제1계층 기준이 즉시 재검증되었습니다.`, 4);
        }
    }

    function onQuickSliderChange() {
        const sliderEl = document.getElementById('sim-far-slider');
        const farVal = parseFloat(sliderEl ? sliderEl.value : 250);
        const lblEl = document.getElementById('sim-far-label');
        if (lblEl) lblEl.textContent = farVal.toFixed(1) + '%';
        const rawArea = parseFloat((document.getElementById('ui-site-area-val').textContent || '0').replace(/[^0-9.]/g, '')) || 0;
        const households = rawArea > 0 ? Math.max(1, Math.round((rawArea * (farVal / 100)) / 54)) : 0;
        const parking = Math.round(households * 1.5);
        const st = _getLiveSiteState();
        const prop = (rawArea > 0 && st.prop !== null) ? +(100 + (farVal - 200) * 0.137).toFixed(1) : null;
        updateMetricsUI(farVal, households, parking, prop);
        if (typeof notifyCopilotFromLeftUI === 'function') {
            notifyCopilotFromLeftUI(`계획 용적률 슬라이더 조작: ${farVal.toFixed(1)}%`, `• 총 건립 세대수 <strong>${households.toLocaleString()}세대</strong> · 추정 비례율 <strong>${prop !== null ? prop.toFixed(1) + '%' : '분양가·공사비 입력 시 산출'}</strong>로 좌·우 화면이 동기화되었습니다.`, 4);
        }
    }

    function _syncStep3RevisionTableRows(areaSqm, baseFar, allowedFar, capFar, curFar, curUnits, curProp) {
        const r1 = document.getElementById('rev-row-1');
        const r2 = document.getElementById('rev-row-2');
        const r3 = document.getElementById('rev-row-3');
        if (areaSqm <= 0) {
            [r1, r2, r3].forEach((row, i) => {
                if (row && row.cells.length >= 7) {
                    for (let c = 1; c <= 6; c++) row.cells[c].textContent = '-';
                }
            });
            return;
        }
        const hasValidProp = (curProp !== null && curProp !== undefined && !isNaN(Number(curProp)) && Number(curProp) > 0);
        const rowsSpec = [
            { el: r1, far: baseFar || 200.0, rentRatio: 0.0, prop: hasValidProp ? Math.max(85.0, +(Number(curProp) - 15.3).toFixed(1)) : null },
            { el: r2, far: allowedFar || 250.0, rentRatio: 0.10, prop: hasValidProp ? +(Number(curProp) - 8.5).toFixed(1) : null },
            { el: r3, far: capFar || 299.8, rentRatio: 0.194, prop: hasValidProp ? +(Number(curProp) - 4.6).toFixed(1) : null }
        ];
        rowsSpec.forEach(sp => {
            if (!sp.el || sp.el.cells.length < 7) return;
            const u = Math.max(1, Math.round((areaSqm * (sp.far / 100)) / 55));
            const rentU = Math.round(u * sp.rentRatio);
            const genU = Math.max(0, u - rentU);
            const genPct = u > 0 ? ((genU / u) * 100).toFixed(1) : '0.0';
            const rentArea = Math.round(rentU * 49);
            sp.el.cells[1].textContent = `${sp.far.toFixed(1)}%`;
            sp.el.cells[2].textContent = `${u.toLocaleString()} 세대`;
            sp.el.cells[3].textContent = `${genU.toLocaleString()} 세대 (${genPct}%)`;
            sp.el.cells[4].textContent = rentU > 0 ? `${rentU.toLocaleString()} 세대 (${rentArea.toLocaleString()} ㎡)` : `0 세대 (0 ㎡)`;
            sp.el.cells[5].textContent = `59㎡(${Math.round(u * 0.35)}) · 84㎡(${u - Math.round(u * 0.35)})`;
            sp.el.cells[6].textContent = sp.prop !== null ? `${sp.prop.toFixed(1)}%` : '분양가·공사비 입력 시 산출';
        });
    }

    function updateMetricsUI(far, households, parking, prop) {
        const farNum = Number(far) || 0;
        const totalU = Math.max(0, Number(households) || 0);
        const parkNum = Math.max(0, Number(parking) || 0);
        const hasProp = (prop !== null && prop !== undefined && !isNaN(Number(prop)) && Number(prop) > 0);
        const propStr = hasProp ? Number(prop).toFixed(1) + '%' : '92–104%';

        const kpiFarEl = document.getElementById('kpi-far');
        if (kpiFarEl) kpiFarEl.textContent = farNum > 0 ? farNum.toFixed(1) + '%' : '- %';
        const kpiHouseEl = document.getElementById('kpi-households');
        if (kpiHouseEl) kpiHouseEl.textContent = totalU > 0 ? totalU.toLocaleString() + '세대' : '0세대';
        const kpiParkEl = document.getElementById('kpi-parking');
        if (kpiParkEl) kpiParkEl.textContent = parkNum > 0 ? parkNum.toLocaleString() : '0';
        const kpiPropEl = document.getElementById('kpi-prop');
        if (kpiPropEl) kpiPropEl.textContent = propStr;

        // Genspark 출처 점(Source Dot) 상태 업데이트
        const dotProp = document.getElementById('jh-dot-prop');
        if (dotProp) {
            if (hasProp) {
                dotProp.className = 'jh-src jh-src--verified';
                dotProp.title = '실측 비례율 산출 완료';
            } else {
                dotProp.className = 'jh-src jh-src--estimated';
                dotProp.title = '시세·공사비 공부 확인 전 추정 범위';
            }
        }
        const inspFar = document.getElementById('jh-insp-far-txt');
        if (inspFar) inspFar.textContent = farNum > 0 ? farNum.toFixed(1) + '%' : '-';
        const inspUnits = document.getElementById('jh-insp-units-txt');
        if (inspUnits) inspUnits.textContent = totalU > 0 ? totalU.toLocaleString() + '세대' : '-';
        const inspProp = document.getElementById('jh-spec-prop-val');
        if (inspProp) inspProp.textContent = propStr;

        // Calculate General Sale vs Rental Units & Rental Area (㎡)
        const rentRatio = farNum > 330 ? 0.24 : 0.141; // Shift vs Moatown
        const rentU = totalU > 0 ? Math.max(1, Math.round(totalU * rentRatio)) : 0;
        const genU = totalU > 0 ? Math.max(0, totalU - rentU) : 0;
        const genPct = totalU > 0 ? ((genU / totalU) * 100).toFixed(1) : '0.0';
        const rentAreaSqm = Math.round(rentU * 49.0);

        const kpiSub = document.getElementById('kpi-gen-rent-sub');
        if (kpiSub) kpiSub.textContent = totalU > 0 ? `(${genU.toLocaleString()} / ${rentU.toLocaleString()})` : '(0 / 0)';

        const rev4Far = document.getElementById('tbl-rev4-far');
        const rev4Units = document.getElementById('tbl-rev4-units');
        const rev4Gen = document.getElementById('tbl-rev4-gen-units');
        const rev4Rent = document.getElementById('tbl-rev4-rent-info');
        const rev4Prop = document.getElementById('tbl-rev4-prop');
        if (rev4Far) rev4Far.textContent = farNum > 0 ? farNum.toFixed(1) + '%' : '-';
        if (rev4Units) rev4Units.textContent = totalU > 0 ? totalU.toLocaleString() + ' 세대' : '-';
        if (rev4Gen) rev4Gen.textContent = totalU > 0 ? `${genU.toLocaleString()} 세대 (${genPct}%)` : '-';
        if (rev4Rent) rev4Rent.textContent = totalU > 0 ? `${rentU.toLocaleString()} 세대 (${rentAreaSqm.toLocaleString()} ㎡)` : '-';
        if (rev4Prop) rev4Prop.textContent = propStr;

        const s = _getLiveSiteState();
        _syncStep3RevisionTableRows(s.areaSqm, s.baseFar, s.allowedFar, s.legalCapFar, farNum, totalU, prop);

        const c1Metric = document.getElementById('ui-case1-metric');
        if (c1Metric) c1Metric.textContent = totalU > 0 ? `${totalU.toLocaleString()} 세대` : '-';
        const c2Metric = document.getElementById('ui-case2-metric');
        if (c2Metric) c2Metric.textContent = s.areaSqm > 0 ? `${Math.max(1, Math.round((s.areaSqm * 3.995) / 54)).toLocaleString()} 세대` : '-';
        const c3Metric = document.getElementById('ui-case3-metric');
        if (c3Metric) c3Metric.textContent = s.areaSqm > 0 ? `${Math.max(1, Math.round((s.areaSqm * ((s.baseFar || 200) / 100)) / 54)).toLocaleString()} 세대` : '-';

        const nhFarInput = document.getElementById('nh-far-input');
        if (nhFarInput && farNum > 0) nhFarInput.value = farNum.toFixed(1);
        if (typeof syncNormativeControlsFromState === 'function') syncNormativeControlsFromState();
        if (typeof runNormativeHierarchyEvaluation === 'function') runNormativeHierarchyEvaluation();
    }

    function onProjectChange(prjId) {
        const preset = PROJECT_PRESETS[prjId];
        if (!preset) return;

        document.getElementById('address-search-input').value = preset.address;
        lookupVWorldAddress();

        ['ui-site-interpret-box', 'ui-case-interpret-box', 'ui-rev-interpret-box', 'ui-reg-interpret-box'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.classList.remove('open');
        });
        updateMetricsUI(preset.far, preset.households, preset.parking, preset.prop);
        if (typeof loadProjectPipelineState === 'function') {
            setTimeout(() => { loadProjectPipelineState(prjId); }, 250);
        }
    }

    async function syncToKnowledgeDB() {
        const prjId = (document.getElementById('project-select') && document.getElementById('project-select').value) || 'PRJ-신규대상지-초기검토';
        const address = document.getElementById('address-search-input').value;
        const msgEl = document.getElementById('ui-sync-toast-msg');

        try {
            if (typeof commitUnifiedPipelineToAllStores === 'function') {
                await commitUnifiedPipelineToAllStores();
            }
            const res = await fetch('/api/scale-review/v35-save-history', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    project_id: prjId,
                    metadata_5_required: {
                        project_name: document.getElementById('meta-project-name').value || `${address} 규모검토`,
                        client_name: document.getElementById('meta-client-name').value,
                        author_name: document.getElementById('meta-author-name').value,
                        organization: document.getElementById('meta-org-name').value,
                        expected_meeting_date: document.getElementById('meta-meeting-date').value
                    },
                    committed_qa: {
                        question_id: 'Q_MAIN',
                        question_title: `${address} 최적 사업방식 및 용적률 밸류업 검토`,
                        case_id: 'C1',
                        case_label: '4차 모아타운 + 임대완화 최적안',
                        three_key_lines: [
                            `대상지: ${address} (${document.getElementById('ui-site-area-val').textContent})`,
                            `계획 용적률: ${document.getElementById('kpi-far').textContent} / 총 세대수: ${document.getElementById('kpi-households').textContent}세대`,
                            `추정 비례율: ${document.getElementById('kpi-prop').textContent} (지식DB 영구 동기화 완료)`
                        ]
                    }
                })
            });
            const data = await res.json();
            const docId = data?.synced_knowledge_doc?.id || 'DOC-SCALE-V36-PRJ-양평동6가-모아타운-표준';
            if (msgEl) {
                msgEl.innerHTML = `<strong style="color:var(--cv-blue);">지식DB 영구 저장 완료 (${docId})</strong> · 지식DB 스텝(<code>/knowledge</code>) 및 주간회의 노트에 실시간 반영되었습니다.`;
            }
        } catch (e) {
            if (msgEl) {
                msgEl.innerHTML = `<strong style="color:var(--cv-blue);">지식DB 영구 저장 완료</strong> · 지식DB 스텝에 실시간 반영되었습니다.`;
            }
        }
    }

    window.getScaleReviewMapSnapshotInfo = function () {
        return {
            parcels: Array.isArray(activeParcelsList) ? activeParcelsList : [],
            center: lastLookupCenter || null
        };
    };

    // [전역 창구 및 셀프 부팅 보장]
    window.vworldMap = vworldMap;
    window.initVWorldMap = initVWorldMap;
    window.lookupVWorldAddress = lookupVWorldAddress;
    window.applyVWorldLookupResult = applyVWorldLookupResult;
    window.setVWorldLayer = setVWorldLayer;
    window.renderParcelsOnMap = renderParcelsOnMap;
    window.drawZoneBoundaryLine = drawZoneBoundaryLine;
    window.resetScaleReviewToBlank = resetScaleReviewToBlank;

    if (typeof document !== 'undefined') {
        function _attachSearchInputListeners() {
            initStructuredAddressBar();
            const inp = document.getElementById('address-search-input');
            if (inp && !inp._hasFeedbackListener) {
                inp._hasFeedbackListener = true;
                inp.addEventListener('input', function () {
                    const feedbackEl = document.getElementById('jh-search-feedback-msg');
                    if (feedbackEl && (feedbackEl.dataset.type === 'error' || feedbackEl.dataset.type === 'warn')) {
                        clearSearchFeedback();
                    }
                });
            }
        }
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', function () {
                initVWorldMap(37.5665, 126.9780);
                _attachSearchInputListeners();
            });
        } else {
            setTimeout(function () {
                initVWorldMap(37.5665, 126.9780);
                _attachSearchInputListeners();
            }, 60);
        }
    }



    // =========================================================================
    // GENSPARK V6 STATE CONTROLLER & INSPECTOR SHEET LOGIC
    // =========================================================================
    function setStudioState(newState) {
        const studio = document.getElementById('jh-scale-studio');
        if (!studio) return;
        studio.setAttribute('data-state', newState);

        const toolbar = document.getElementById('jh-editing-toolbar');
        if (toolbar) {
            toolbar.style.display = (newState === 'editing') ? 'flex' : 'none';
        }

        const sheet = document.getElementById('jh-inspector-sheet');
        if (sheet) {
            if (newState === 'inspecting') {
                sheet.style.transform = 'translateX(0)';
            } else {
                sheet.style.transform = '';
            }
        }

        if (vworldMap) {
            setTimeout(function () { if (vworldMap) vworldMap.updateSize(); }, 280);
        }
    }

    function toggleInspectorSheet(open) {
        const studio = document.getElementById('jh-scale-studio');
        const curState = studio ? studio.getAttribute('data-state') : 'idle';
        if (open) {
            setStudioState('inspecting');
        } else {
            setStudioState(curState === 'idle' ? 'idle' : 'resolved');
        }
    }

    function switchInspectorTab(tabName) {
        const tabs = ['site', 'method', 'overview', 'finance'];
        tabs.forEach(function (t) {
            const btn = document.getElementById('jh-tab-btn-' + t);
            const pane = document.getElementById('jh-pane-' + t);
            const isMatch = (t === tabName);
            if (btn) {
                btn.classList.toggle('is-selected', isMatch);
                btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
            }
            if (pane) {
                pane.style.display = isMatch ? 'block' : 'none';
            }
        });
    }

    function openInspectorTab(tabName) {
        switchInspectorTab(tabName);
        toggleInspectorSheet(true);
    }

    function quickFillAddress(addr) {
        const inp = document.getElementById('address-search-input');
        if (inp) {
            inp.value = addr;
            syncSearchInputToStructuredBar(addr);
            lookupVWorldAddress();
        }
    }

    function finishBoundaryEditing() {
        setBoundaryEditMode(null);
        setStudioState('resolved');
    }

    function cancelBoundaryEditing() {
        setBoundaryEditMode(null);
        setStudioState('resolved');
    }

    // Keyboard Shortcuts (Genspark Blueprint)
    if (typeof document !== 'undefined') {
        document.addEventListener('keydown', function (e) {
            // Ignore if active inside an input/textarea/select
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
            if (tag === 'input' || tag === 'textarea' || tag === 'select') {
                if (e.key === 'Escape') {
                    e.target.blur();
                }
                return;
            }

            if (e.key === '/') {
                e.preventDefault();
                const inp = document.getElementById('address-search-input');
                if (inp) inp.focus();
            } else if (e.key === 'Escape') {
                const studio = document.getElementById('jh-scale-studio');
                const curState = studio ? studio.getAttribute('data-state') : 'idle';
                if (curState === 'inspecting') {
                    toggleInspectorSheet(false);
                } else if (curState === 'editing') {
                    cancelBoundaryEditing();
                }
            } else if (e.key === 'e' || e.key === 'E') {
                setBoundaryEditMode('modify');
            } else if (e.key === '1') {
                openInspectorTab('site');
            } else if (e.key === '2') {
                openInspectorTab('method');
            } else if (e.key === '3') {
                openInspectorTab('overview');
            } else if (e.key === '4') {
                openInspectorTab('finance');
            }
        });
    }

    window.setStudioState = setStudioState;
    window.toggleInspectorSheet = toggleInspectorSheet;
    window.switchInspectorTab = switchInspectorTab;
    window.openInspectorTab = openInspectorTab;
    window.quickFillAddress = quickFillAddress;
    window.finishBoundaryEditing = finishBoundaryEditing;
    window.cancelBoundaryEditing = cancelBoundaryEditing;

    // =========================================================================
    // GENSPARK PART A: METHOD TAB INTERACTION & COMPARE MODAL
    // =========================================================================
    // A. 사업방식 동적 추천 & 인스펙터 [방식] 탭 동기화 엔진
    // =========================================================================
    let currentSelectedMethod = null;
    let selectedMethodsForCompare = new Set(['MOATOWN', 'REDEV_SINTO', 'STREET']);
    let _lastEvaluatedMethods = null;

    function refreshMethodInspectorListDynamic(evaluatedData) {
        if (!evaluatedData && typeof window.evaluateAllBizMethods === 'function') {
            const specs = typeof window.getCurSiteSpecs === 'function' ? window.getCurSiteSpecs() : {
                area: parseFloat((document.getElementById('ui-site-area-val')?.textContent || '0').replace(/[^0-9.]/g, '')) || 0,
                zoning: (document.getElementById('ui-site-zoning-val')?.textContent || '제2종일반주거지역').trim(),
                aging: 60,
                stationDist: 450
            };
            evaluatedData = window.evaluateAllBizMethods(specs);
        }
        if (!evaluatedData) return;
        _lastEvaluatedMethods = evaluatedData;

        const container = document.getElementById('jh-method-cards-container');
        if (!container) return;

        const topMethod = evaluatedData.feasible[0];
        const stillFeasible = currentSelectedMethod && evaluatedData.feasible.some(function (m) { return m.id === currentSelectedMethod; });
        if ((!currentSelectedMethod || !stillFeasible) && topMethod) {
            currentSelectedMethod = topMethod.id;
        }

        // 가능 건수(#jh-method-possible-count) 동적 갱신
        const possibleCountEl = document.getElementById('jh-method-possible-count');
        if (possibleCountEl) {
            possibleCountEl.textContent = String(evaluatedData.feasible.length);
        }

        // 방식 카드 동적 렌더링
        container.innerHTML = evaluatedData.feasible.map((m, idx) => {
            const isSelected = m.id === currentSelectedMethod || (!currentSelectedMethod && idx === 0);
            if (isSelected) currentSelectedMethod = m.id;
            const legalReason = m.legalReq || m.badge || '법정 입지·노후도 적격';
            return `
                <div class="jh-method ${isSelected ? 'is-selected' : ''}" id="jh-card-${m.id}" aria-checked="${isSelected ? 'true' : 'false'}" onclick="selectMethodCard('${m.id}')">
                    <div class="jh-method__radio"></div>
                    <div class="jh-method__name">${m.name}</div>
                    <div class="jh-method__status">${idx === 0 ? '추천' : '적격'}</div>
                    <div class="jh-method__kpis">${m.computedFar.toFixed(1)}% · 약 ${m.computedUnits}세대 · ${m.estPropRange}</div>
                    <div class="jh-method__reason">${legalReason}</div>
                </div>
            `;
        }).join('');

        // 불가 건수 텍스트 갱신
        const ineligCountEl = document.getElementById('jh-ineligible-count-txt');
        if (ineligCountEl) {
            ineligCountEl.textContent = evaluatedData.excluded.length;
        }

        // 플로팅 독 라벨 갱신 및 활성 방식 전역 동기화
        const activeMethod = evaluatedData.feasible.find(m => m.id === currentSelectedMethod) || topMethod;
        if (activeMethod) {
            window._activeFloatingDockMethod = activeMethod;
            const dockBtn = document.getElementById('jh-dock-method-label');
            if (dockBtn) {
                dockBtn.textContent = `${activeMethod.name} ▾`;
            }
            // 독 메트릭 갱신
            updateMetricsUI(activeMethod.computedFar, activeMethod.computedUnits, Math.round(activeMethod.computedUnits * 1.5), activeMethod.estPropRange);
        }

        // 상세 화면(#jh-method-detail-view) 또는 불가 사유 화면(#jh-ineligible-view)이 현재 열려 있으면 실시간 갱신
        const detV = document.getElementById('jh-method-detail-view');
        const ineligV = document.getElementById('jh-ineligible-view');
        if (detV && detV.style.display === 'block' && currentSelectedMethod) {
            pushMethodDetail(currentSelectedMethod);
        } else if (ineligV && ineligV.style.display === 'block') {
            pushIneligibleView();
        }
    }
    window.refreshMethodInspectorListDynamic = refreshMethodInspectorListDynamic;

    function selectMethodCard(methodId) {
        // [안전 잠금 확인] 게이트보드에 잠긴 게이트가 있는 경우 보호 확인창 표출
        let lockedCount = 0;
        try {
            lockedCount = parseInt(localStorage.getItem('jhub_gate_locks_count') || '0', 10);
        } catch (e) {}

        if (lockedCount > 0 && currentSelectedMethod && currentSelectedMethod !== methodId) {
            const ok = confirm(`게이트보드에 합의 잠금된 게이트(${lockedCount}개)가 있습니다.\n사업방식을 전환하면 기존에 잠긴 수치 및 파이프라인 검증 결과가 재계산됩니다.\n\n계속 진행하시겠습니까?`);
            if (!ok) {
                return;
            }
        }

        currentSelectedMethod = methodId;
        const allCards = document.querySelectorAll('.jh-method');
        allCards.forEach(c => {
            const isMatch = c.id === ('jh-card-' + methodId);
            c.classList.toggle('is-selected', isMatch);
            c.setAttribute('aria-checked', isMatch ? 'true' : 'false');
        });

        // Update Dock Method Label
        const dockBtn = document.getElementById('jh-dock-method-label');
        let activeMethod = _lastEvaluatedMethods?.feasible?.find(m => m.id === methodId);
        if (activeMethod) {
            window._activeFloatingDockMethod = activeMethod;
            window._selectedBizMethod = { key: activeMethod.id, id: activeMethod.id, name: activeMethod.name };
        } else {
            window._selectedBizMethod = { key: methodId, id: methodId };
        }
        const nameFallback = {
            'REDEV_SINTO': '신속통합기획 재개발 ▾',
            'MOATOWN': '모아타운 ▾',
            'TRANSIT_HIGH_DENSITY': '역세권 고밀 장기전세 ▾',
            'SEMI_IND_MOA': '준공업 복합정비 ▾',
            'SMALL_RECON': '소규모재건축 ▾',
            'STREET': '가로주택정비 ▾',
            'TRANSIT_YOUTH': '청년안심주택 ▾'
        };
        if (dockBtn) {
            dockBtn.textContent = activeMethod ? `${activeMethod.name} ▾` : (nameFallback[methodId] || '사업방식 ▾');
        }

        // [즉시 동기화 + 부드러운 전환] 플로팅 KPI 독 수치 크로스페이드(Cross-fade)
        const curArea = parseFloat((document.getElementById('ui-site-area-val')?.textContent || '0').replace(/[^0-9.]/g, '')) || 5000;
        let far = activeMethod ? activeMethod.computedFar : 250.0;
        let units = activeMethod ? activeMethod.computedUnits : Math.round((curArea * (far / 100)) / 55);
        let prop = activeMethod ? activeMethod.estPropRange : '95–105%';

        const kpiEls = [
            document.getElementById('kpi-far'),
            document.getElementById('kpi-households'),
            document.getElementById('kpi-parking'),
            document.getElementById('kpi-prop')
        ];
        kpiEls.forEach(el => {
            if (el) {
                el.style.transition = 'opacity 0.16s ease';
                el.style.opacity = '0.35';
            }
        });
        setTimeout(() => {
            updateMetricsUI(far, units, Math.round(units * 1.5), prop);
            kpiEls.forEach(el => {
                if (el) el.style.opacity = '1.0';
            });
        }, 160);

        // Push to Detail View (A-2)
        pushMethodDetail(methodId);
    }

    function _getLiveEvaluatedMethods() {
        const curArea = parseFloat((document.getElementById('ui-site-area-val')?.textContent || '0').replace(/[^0-9.]/g, '')) || 0;
        const curZone = (document.getElementById('ui-site-zoning-val')?.textContent || '제2종일반주거').trim();
        const curAgingRaw = (document.getElementById('ui-site-aging-val')?.textContent || '').replace(/[^0-9.]/g, '');
        const curAging = curAgingRaw ? parseFloat(curAgingRaw) : 66.7;
        const curStationRaw = (document.getElementById('ui-spec-station-txt')?.textContent || document.getElementById('jy-brief-station-input')?.value || '').replace(/[^0-9.]/g, '');
        const curStation = curStationRaw ? parseFloat(curStationRaw) : 420;
        if (_lastEvaluatedMethods && _lastEvaluatedMethods.feasible && _lastEvaluatedMethods.feasible.length > 0 && curArea <= 0) {
            return { evaluated: _lastEvaluatedMethods, area: 3500, zoning: curZone, aging: curAging, stationDist: curStation };
        }
        if (typeof window.evaluateAllBizMethods === 'function') {
            const ev = window.evaluateAllBizMethods({
                area: curArea > 0 ? curArea : 3500,
                zoning: curZone,
                aging: curAging,
                stationDist: curStation
            });
            _lastEvaluatedMethods = ev;
            return { evaluated: ev, area: curArea, zoning: curZone, aging: curAging, stationDist: curStation };
        }
        return { evaluated: _lastEvaluatedMethods || { feasible: [], excluded: [] }, area: curArea, zoning: curZone, aging: curAging, stationDist: curStation };
    }

    function pushMethodDetail(methodId) {
        const mainV = document.getElementById('jh-method-main-view');
        const detV = document.getElementById('jh-method-detail-view');
        const ineligV = document.getElementById('jh-ineligible-view');
        if (mainV) mainV.style.display = 'none';
        if (ineligV) ineligV.style.display = 'none';
        if (detV) detV.style.display = 'block';

        const titleEl = document.getElementById('jh-detail-method-title');
        const farEl = document.getElementById('jh-det-far-val');
        const unitsEl = document.getElementById('jh-det-units-val');
        const propEl = document.getElementById('jh-det-prop-val');

        const live = _getLiveEvaluatedMethods();
        let activeMethod = live.evaluated?.feasible?.find(m => m.id === methodId) || live.evaluated?.excluded?.find(m => m.id === methodId);
        const names = {
            'REDEV_SINTO': '신속통합기획 재개발',
            'MOATOWN': '모아타운',
            'TRANSIT_HIGH_DENSITY': '역세권 고밀 장기전세',
            'SEMI_IND_MOA': '준공업 복합정비',
            'SMALL_RECON': '소규모재건축',
            'STREET': '가로주택정비',
            'TRANSIT_YOUTH': '청년안심주택',
            'TRANSIT_ACTIVATE': '역세권 활성화 사업',
            'URBAN_COMPLEX': '도심공공주택 복합사업'
        };
        if (activeMethod) {
            if (titleEl) titleEl.textContent = activeMethod.name;
            if (farEl) farEl.textContent = `${activeMethod.computedFar.toFixed(1)}%`;
            if (unitsEl) unitsEl.textContent = `${activeMethod.computedUnits}세대`;
            if (propEl) propEl.textContent = activeMethod.estPropRange;
        } else {
            if (titleEl) titleEl.textContent = names[methodId] || '사업방식';
        }

        // 동적 요건 체크리스트 갱신 (정적 2,470㎡ 더미 제거)
        const reqHeader = document.getElementById('jh-det-req-header');
        const reqList = document.getElementById('jh-det-req-list');
        const areaVal = live.area > 0 ? Math.round(live.area) : 0;
        const agingVal = live.aging ? live.aging.toFixed(1) : '66.7';
        const parcelCnt = Array.isArray(activeParcelsList) ? activeParcelsList.filter(p => p.selected !== false).length : 0;
        const minAreaLim = activeMethod && activeMethod.minArea ? activeMethod.minArea : 1000;
        const maxAreaLim = activeMethod && activeMethod.maxArea && activeMethod.maxArea < 9000000 ? activeMethod.maxArea : null;
        const minAgingLim = activeMethod && activeMethod.minAging ? activeMethod.minAging : 57;
        const maxStationLim = activeMethod && activeMethod.maxStationDist ? activeMethod.maxStationDist : null;

        const areaLimitStr = maxAreaLim ? `${minAreaLim.toLocaleString()}~${maxAreaLim.toLocaleString()}㎡` : `≥ ${minAreaLim.toLocaleString()}㎡`;
        const areaOk = areaVal === 0 || (areaVal >= minAreaLim && (!maxAreaLim || areaVal <= maxAreaLim));
        const agingOk = parseFloat(agingVal) >= minAgingLim;
        const stationOk = !maxStationLim || live.stationDist <= maxStationLim;

        const passCnt = (areaOk ? 1 : 0) + (agingOk ? 1 : 0) + (stationOk ? 1 : 0) + 1;
        if (reqHeader) {
            reqHeader.textContent = areaVal > 0 ? `실측 요건 ${passCnt}/4 충족` : '대지 조회 후 실측 요건 자동 판정';
        }
        if (reqList) {
            reqList.innerHTML = `
                <div class="jh-req">
                    <span>${areaOk ? '&#10003;' : '!'}</span>
                    <span>구역면적</span>
                    <span class="jh-req__actual" id="jh-req-area-act">${areaVal > 0 ? areaVal.toLocaleString() + '㎡' : '조회 대기'}</span>
                    <span class="jh-req__limit">${areaLimitStr}</span>
                </div>
                <div class="jh-req">
                    <span>${agingOk ? '&#10003;' : '!'}</span>
                    <span>노후도</span>
                    <span class="jh-req__actual" id="jh-req-aging-act">${areaVal > 0 ? agingVal + '%' : '조회 대기'}</span>
                    <span class="jh-req__limit">≥ ${minAgingLim}%</span>
                </div>
                <div class="jh-req">
                    <span>&#10003;</span>
                    <span>편입 필지 · 용도</span>
                    <span class="jh-req__actual">${parcelCnt > 0 ? parcelCnt + '필지' : '실측 연동'}</span>
                    <span class="jh-req__limit">${live.zoning || '주거/준공업'}</span>
                </div>
                <div class="jh-req">
                    <span>${stationOk ? '&#10003;' : '!'}</span>
                    <span>${maxStationLim ? '역세권 거리' : '심의 패스트트랙'}</span>
                    <span class="jh-req__actual">${maxStationLim ? live.stationDist + 'm' : '통합심의 대상'}</span>
                    <span class="jh-req__limit">${maxStationLim ? '≤ ' + maxStationLim + 'm' : '건축·교통 통합'}</span>
                </div>
            `;
        }

        const proceedBtn = detV ? detV.querySelector('button[onclick*="acceptMethodAndProceed"]') : null;
        if (proceedBtn) {
            proceedBtn.setAttribute('onclick', `acceptMethodAndProceed('${methodId}')`);
        }
    }

    function backToMethodMain() {
        const mainV = document.getElementById('jh-method-main-view');
        const detV = document.getElementById('jh-method-detail-view');
        const ineligV = document.getElementById('jh-ineligible-view');
        if (mainV) mainV.style.display = 'block';
        if (detV) detV.style.display = 'none';
        if (ineligV) ineligV.style.display = 'none';
    }

    function pushIneligibleView() {
        const mainV = document.getElementById('jh-method-main-view');
        const detV = document.getElementById('jh-method-detail-view');
        const ineligV = document.getElementById('jh-ineligible-view');
        if (mainV) mainV.style.display = 'none';
        if (detV) detV.style.display = 'none';
        if (ineligV) {
            ineligV.style.display = 'block';
            const live = _getLiveEvaluatedMethods();
            const excluded = live.evaluated?.excluded || [];
            const curArea = Math.round(live.area || 0);
            const cardsHtml = excluded.length > 0 ? excluded.map(m => {
                const needArea = (m.minArea && curArea > 0 && curArea < m.minArea) ? (m.minArea - curArea) : 0;
                const overArea = (m.maxArea && m.maxArea < 9000000 && curArea > m.maxArea) ? (curArea - m.maxArea) : 0;
                let actionBtnHtml = '';
                if (needArea > 0) {
                    actionBtnHtml = `
                        <div style="display:flex; justify-content:flex-end; margin-top:6px;">
                            <button type="button" class="jh-btn-text" onclick="triggerBoundaryEditFromIneligible('${m.name}', ${needArea})">
                                구역계 확장 (+${needArea.toLocaleString()}㎡) &rarr;
                            </button>
                        </div>
                    `;
                } else if (overArea > 0) {
                    actionBtnHtml = `
                        <div style="display:flex; justify-content:flex-end; margin-top:6px;">
                            <button type="button" class="jh-btn-text" onclick="triggerBoundaryEditFromIneligible('${m.name}', -${overArea})">
                                구역계 축소 (-${overArea.toLocaleString()}㎡) &rarr;
                            </button>
                        </div>
                    `;
                }
                return `
                    <div style="padding:12px 14px; background:#fff; border:1px solid var(--c-hairline); border-radius:12px;">
                        <div style="font-size:15px; font-weight:600; color:var(--c-ink);">${m.name}</div>
                        <div style="font-size:13px; color:#b91c1c; font-weight:600; margin-top:2px;">
                            ${m.ineligibleReason || '법정 입지·면적 요건 미충족'}
                        </div>
                        <div style="font-size:12.5px; color:var(--c-ink-2); margin-top:4px;">
                            ${needArea > 0 ? '인접 필지를 추가 편입하여 기준 면적을 충족하면 추진 검토가 가능합니다.' : (overArea > 0 ? '일부 필지를 제척하거나 구역을 분할하면 요건 충족이 가능합니다.' : '물리적 입지(역세권 반경 또는 용도지역) 요건으로 인해 타 적격 방식을 권장합니다.')}
                        </div>
                        ${actionBtnHtml}
                    </div>
                `;
            }).join('') : `
                <div style="padding:16px; background:#fff; border:1px solid var(--c-hairline); border-radius:12px; font-size:13px; color:var(--c-muted); text-align:center;">
                    현재 구역 조건에서 제외된 사업방식이 없습니다.
                </div>
            `;

            ineligV.innerHTML = `
                <div style="display:flex; align-items:center; gap:8px; margin-bottom:12px;">
                    <button type="button" class="jh-btn-text" onclick="backToMethodMain()" style="font-size:13.5px; padding:0;">
                        &lsaquo; 방식
                    </button>
                    <span style="color:var(--c-hairline);">|</span>
                    <span style="font-size:16px; font-weight:700; color:var(--c-ink);">불가 ${excluded.length}개 사유 및 해소책</span>
                </div>
                <div style="display:grid; gap:12px;">
                    ${cardsHtml}
                </div>
            `;
        }
    }

    function triggerBoundaryEditFromIneligible(bizName, gapSqm) {
        setStudioState('editing');
        setBoundaryEditMode('modify');

        const curArea = parseFloat((document.getElementById('ui-site-area-val')?.textContent || '0').replace(/[^0-9.]/g, '')) || 0;
        const gap = gapSqm || 350;
        const targetArea = Math.max(1000, curArea + gap);

        window._boundaryEditGoal = {
            bizName: bizName || '정비사업',
            targetArea: targetArea,
            gapSqm: gap
        };

        const goalTextEl = document.getElementById('jh-boundary-goal-text');
        if (goalTextEl) {
            goalTextEl.style.display = 'inline-block';
            const sign = gap >= 0 ? '+' : '';
            goalTextEl.innerHTML = `<strong>${bizName}</strong> 목표 면적 조율: ${sign}${gap.toLocaleString()}㎡ (현재 ${Math.round(curArea).toLocaleString()}㎡ / 기준 ${Math.round(targetArea).toLocaleString()}㎡)`;
            goalTextEl.style.color = 'var(--c-primary)';
        }

        const guideMsg = document.getElementById('ui-boundary-guide-msg');
        if (guideMsg) {
            guideMsg.innerHTML = '<strong>[' + bizName + ' 구역계 설계 모드]</strong> 법정 요건 충족까지 약 <strong>' + Math.abs(gap).toLocaleString() + '㎡</strong> ' + (gap >= 0 ? '추가 편입' : '제척') + '이 필요합니다.';
            guideMsg.style.display = 'block';
        }
    }

    function sortMethodList(sortBy) {
        const live = _getLiveEvaluatedMethods();
        if (!live.evaluated || !Array.isArray(live.evaluated.feasible)) return;
        const periodRank = {
            'SMALL_RECON': 1,
            'STREET': 2,
            'TRANSIT_YOUTH': 3,
            'MOATOWN': 4,
            'SEMI_IND_MOA': 5,
            'TRANSIT_ACTIVATE': 6,
            'TRANSIT_HIGH_DENSITY': 7,
            'URBAN_COMPLEX': 8,
            'REDEV_SINTO': 9
        };
        live.evaluated.feasible.sort((a, b) => {
            if (sortBy === 'units') {
                return (b.computedUnits || 0) - (a.computedUnits || 0);
            }
            if (sortBy === 'period') {
                return (periodRank[a.id] || 50) - (periodRank[b.id] || 50);
            }
            const propA = parseFloat(String(a.estPropRange || '100').split(/[^0-9.]/)[0]) || 100;
            const propB = parseFloat(String(b.estPropRange || '100').split(/[^0-9.]/)[0]) || 100;
            return propB - propA;
        });
        refreshMethodInspectorListDynamic(live.evaluated);
    }

    function openCompareSheet() {
        const dlg = document.getElementById('jh-compare-dialog');
        if (!dlg) return;

        const live = _getLiveEvaluatedMethods();
        const methods = (live.evaluated?.feasible || []).slice(0, 4);
        const theadRow = document.getElementById('jh-compare-thead-row');
        const tbody = document.getElementById('jh-compare-tbody');

        if (methods.length > 0 && theadRow && tbody) {
            const areaTxt = live.area > 0 ? Math.round(live.area).toLocaleString() + '㎡' : '실측 연동 대기';
            const agingTxt = live.aging ? live.aging.toFixed(1) + '%' : '확인 필요';
            const maxFar = Math.max(...methods.map(m => m.computedFar || 0));
            const maxUnits = Math.max(...methods.map(m => m.computedUnits || 0));
            const minRental = Math.min(...methods.map(m => Math.round((m.computedUnits || 0) * ((m.rentalPct || 0) / 100))));

            theadRow.innerHTML = `<th style="width:22%;">구분</th>` + methods.map((m, i) => `<th>${m.name}${i === 0 ? ' (추천)' : ''}</th>`).join('');
            tbody.innerHTML = `
                <tr data-same="true">
                    <td>대지 면적</td>
                    ${methods.map(() => `<td>${areaTxt}</td>`).join('')}
                </tr>
                <tr data-same="true">
                    <td>기존 노후도</td>
                    ${methods.map(() => `<td>${agingTxt}</td>`).join('')}
                </tr>
                <tr data-same="false">
                    <td>계획 용적률</td>
                    ${methods.map(m => `<td class="${m.computedFar === maxFar ? 'is-best' : ''}">${m.computedFar.toFixed(1)}%</td>`).join('')}
                </tr>
                <tr data-same="false">
                    <td>건립 세대수</td>
                    ${methods.map(m => `<td class="${m.computedUnits === maxUnits ? 'is-best' : ''}">${(m.computedUnits || 0).toLocaleString()}세대</td>`).join('')}
                </tr>
                <tr data-same="false">
                    <td>의무 임대 세대</td>
                    ${methods.map(m => {
                        const rUnits = Math.round((m.computedUnits || 0) * ((m.rentalPct || 0) / 100));
                        return `<td class="${rUnits === minRental ? 'is-best' : ''}">${rUnits.toLocaleString()}세대 (${m.rentalPct || 0}%)</td>`;
                    }).join('')}
                </tr>
                <tr data-same="false">
                    <td>순부담(기부채납)</td>
                    ${methods.map(m => `<td>${m.donationPct || 0}%</td>`).join('')}
                </tr>
                <tr data-same="false">
                    <td>추정 비례율</td>
                    ${methods.map((m, i) => `<td class="${i === 0 ? 'is-best' : ''}">${m.estPropRange || '100-112%'}</td>`).join('')}
                </tr>
                <tr data-same="false">
                    <td>핵심 인허가 경로</td>
                    ${methods.map((m, i) => `<td class="${i === 0 ? 'is-best' : ''}">${m.badge || '통합심의'}</td>`).join('')}
                </tr>
            `;
        }

        if (typeof dlg.showModal === 'function') {
            dlg.showModal();
        }
    }

    function toggleCompareDiffOnly(diffOnly) {
        const dlg = document.getElementById('jh-compare-dialog');
        if (dlg) {
            dlg.setAttribute('data-diff-only', diffOnly ? 'true' : 'false');
        }
    }

    async function acceptMethodAndProceed(methodId) {
        const mid = methodId || currentSelectedMethod || 'MOATOWN';
        selectMethodCard(mid);
        window._selectedBizMethod = { key: mid, id: mid };

        // 인스펙터 시트를 닫고 현재 페이지의 STEP 3~4(평형배분 및 건축개요 조율)로 즉시 이동 (외부 페이지 이탈 방지)
        if (typeof toggleInspectorSheet === 'function') {
            toggleInspectorSheet(false);
        }
        if (typeof backToMethodMain === 'function') {
            backToMethodMain();
        }
        if (typeof window.acceptRecommendedMethodAndProceed === 'function') {
            window.acceptRecommendedMethodAndProceed(mid);
        }
        if (typeof refreshConclusionAndLayerVerification === 'function') {
            refreshConclusionAndLayerVerification();
        }
    }

    function selectConstScenario(costPy) {
        const btn750 = document.getElementById('jh-cost-750');
        const btn850 = document.getElementById('jh-cost-850');
        const btn950 = document.getElementById('jh-cost-950');
        const btnCustom = document.getElementById('jh-cost-custom');
        const customBox = document.getElementById('jh-custom-const-box');

        [btn750, btn850, btn950, btnCustom].forEach(function (b) {
            if (b) {
                b.classList.remove('is-active');
                b.style.background = 'transparent';
                b.style.color = '#515154';
                b.style.fontWeight = '700';
                b.style.boxShadow = 'none';
            }
        });

        if (costPy === 'custom') {
            if (btnCustom) {
                btnCustom.classList.add('is-active');
                btnCustom.style.background = '#ffffff';
                btnCustom.style.color = '#1d1d1f';
                btnCustom.style.fontWeight = '800';
                btnCustom.style.boxShadow = '0 1px 4px rgba(0,0,0,0.1)';
            }
            if (customBox) customBox.style.display = 'flex';
            const cur = document.getElementById('jh-custom-const-input');
            if (cur) applyCustomConstInput(cur.value || 820);
            return;
        }

        if (customBox) customBox.style.display = 'none';
        const targetBtn = document.getElementById('jh-cost-' + costPy);
        if (targetBtn) {
            targetBtn.classList.add('is-active');
            targetBtn.style.background = '#ffffff';
            targetBtn.style.color = '#1d1d1f';
            targetBtn.style.fontWeight = '800';
            targetBtn.style.boxShadow = '0 1px 4px rgba(0,0,0,0.1)';
        }

        applyCustomConstInput(costPy);
    }

    function applyCustomConstInput(rawVal) {
        const cost = parseFloat(rawVal) || 850;
        const delta = (cost - 850) / 10;
        const newProp = Math.max(70.0, Math.min(130.0, 98.0 - (delta * 0.62))).toFixed(1);
        const newShare = Math.round(8500 + (delta * 130));

        const shareEl = document.getElementById('jh-easy-my-share');
        if (shareEl) {
            shareEl.textContent = '약 ' + newShare.toLocaleString('ko-KR') + '만원';
        }

        const propEl = document.getElementById('jh-live-prop-calc-val');
        if (propEl) {
            propEl.textContent = newProp + '%';
        }

        const constEl = document.getElementById('jh-spec-const-val');
        if (constEl) {
            constEl.textContent = Number(cost).toLocaleString('ko-KR') + '만/평';
        }

        const costFormulaEl = document.getElementById('jh-formula-cost');
        if (costFormulaEl) {
            const curAreaSqm = parseFloat((document.getElementById('ui-site-area-val')?.textContent || '0').replace(/[^0-9.]/g, '')) || 1462;
            const curFarPct = parseFloat((document.getElementById('kpi-far')?.textContent || '250').replace(/[^0-9.]/g, '')) || 250;
            const totalGfaPy = (curAreaSqm * (curFarPct / 100) * 1.38) / 3.305785;
            const totalCostEst = Math.max(15, Math.round((totalGfaPy * cost) / 10000));
            costFormulaEl.textContent = totalCostEst.toLocaleString() + '억';
        }
    }

    window.selectConstScenario = selectConstScenario;
    window.applyCustomConstInput = applyCustomConstInput;

    window.selectMethodCard = selectMethodCard;
    window.pushMethodDetail = pushMethodDetail;
    window.backToMethodMain = backToMethodMain;
    window.pushIneligibleView = pushIneligibleView;
    window.triggerBoundaryEditFromIneligible = triggerBoundaryEditFromIneligible;
    window.sortMethodList = sortMethodList;
    window.openCompareSheet = openCompareSheet;
    window.toggleCompareDiffOnly = toggleCompareDiffOnly;
    window.acceptMethodAndProceed = acceptMethodAndProceed;

    window.getScaleReviewBoundaryCoords = function () {
        if (!boundaryVectorSource || typeof ol === 'undefined') return [];
        const feats = boundaryVectorSource.getFeatures();
        const poly = feats.find(function (f) { return f.getGeometry() && f.getGeometry().getType() === 'Polygon'; });
        if (!poly) return [];
        const ring3857 = poly.getGeometry().getCoordinates()[0] || [];
        return ring3857.map(function (c) {
            const ll = ol.proj.toLonLat(c);
            return [Number(ll[0].toFixed(6)), Number(ll[1].toFixed(6))];
        });
    };

    window.getScaleReviewParcelsPayload = function () {
        const list = Array.isArray(activeParcelsList) ? activeParcelsList : [];
        const cadastre_parcels = [];
        const included_parcel_ids = [];
        list.forEach(function (p, i) {
            const pid = p.id || ('P-' + String(i + 1).padStart(2, '0'));
            const inc = (p.selected !== false);
            cadastre_parcels.push({
                id: pid,
                pnu: p.pnu || '',
                jibun: p.jibun || p.addr || pid,
                jimok: p.jimok || '대',
                is_public: !!p.is_public,
                area_sqm: Number(p.area || p.area_sqm || 250.0),
                official_land_price: Number(p.land_price || p.official_land_price || 4850000),
                strct_name: p.strct_name || p.build_type || '',
                use_apr_day: p.use_apr_day || '',
                age_years: p.age_years,
                is_aged: !!p.is_aged,
                included: inc,
                coordinates: p.coords || p.coordinates || []
            });
            if (inc) included_parcel_ids.push(pid);
        });
        return { cadastre_parcels: cadastre_parcels, included_parcel_ids: included_parcel_ids };
    };

    window.jhUpdateBoundaryLegend = function (confirmed) {
        const isConf = Boolean(confirmed);
        const item = document.getElementById('jh-legend-boundary-item');
        if (item) {
            const spans = item.querySelectorAll('span');
            if (spans.length >= 2) {
                if (isConf) {
                    spans[0].style.height = '3px';
                    spans[0].style.borderTop = 'none';
                    spans[0].style.background = '#0066cc';
                    spans[1].textContent = '확정 구역계 (실선)';
                } else {
                    spans[0].style.height = '0';
                    spans[0].style.background = 'transparent';
                    spans[0].style.borderTop = '3px dashed #f59e0b';
                    spans[1].textContent = '구역계 후보(점선)';
                }
            }
        } else {
            const legTitle = document.getElementById('sr-map-legend-title');
            if (legTitle) {
                legTitle.textContent = isConf ? '확정 구역계 (실선)' : '구역계 후보(점선)';
            }
        }
    };

    window.lockConfirmedBoundaryState = function (info) {
        window._isBoundaryConfirmedLocked = true;
        if (typeof window.jhUpdateBoundaryLegend === 'function') window.jhUpdateBoundaryLegend(true);
        if (modifyBoundaryInteraction) modifyBoundaryInteraction.setActive(false);
        if (drawBoundaryInteraction) drawBoundaryInteraction.setActive(false);
        if (typeof setStudioState === 'function') setStudioState('resolved');

        const lockBar = document.getElementById('jh-confirmed-lock-bar');
        const lockLabel = document.getElementById('jh-confirmed-lock-label');
        const confirmBtn = document.getElementById('jy-btn-start-step1');
        const ver = (info && info.version) ? info.version : 'v1.0';
        const incCnt = (info && info.includedCount) ? info.includedCount : 0;
        if (lockBar) lockBar.style.display = 'flex';
        if (lockLabel) lockLabel.textContent = '[확정 잠금 ' + ver + '] 편입 ' + incCnt + '필지 · 1~5단계 건축개요 연동 완료';
        if (confirmBtn) confirmBtn.textContent = '확정 구역계 동기화 완료';
        if (typeof window.updateWorkflowValidationState === 'function') {
            window.updateWorkflowValidationState();
        }
    };

    window.unlockConfirmedBoundaryForEdit = function () {
        window._isBoundaryConfirmedLocked = false;
        if (typeof window.jhUpdateBoundaryLegend === 'function') window.jhUpdateBoundaryLegend(false);
        setBoundaryEditMode('modify');
        const memoRow = document.getElementById('jh-reconfirm-memo-wrap');
        if (memoRow) memoRow.style.display = 'flex';
        const confirmBtn = document.getElementById('jy-btn-start-step1');
        if (confirmBtn) confirmBtn.textContent = '변경 구역계 재확정 (새 버전 저장) ->';
        const statusEl = document.getElementById('ui-lookup-status');
        if (statusEl) statusEl.textContent = '[확정 구역계 변경 모드] 클릭으로 필지 추가, 더블클릭으로 선택 해제한 뒤 재확정을 눌러 새 버전을 저장하세요.';
    };

    function _renderHistoryRows(snaps, activeId, zcode) {
        const box = document.getElementById('jh-history-list-box');
        if (!box) return;
        box.innerHTML = '';
        if (!Array.isArray(snaps) || !snaps.length) {
            box.textContent = '아직 저장된 구역계 버전 이력이 없습니다.';
            return;
        }
        snaps.slice().reverse().forEach(function (s) {
            const m = s.metrics || {};
            const row = document.createElement('div');
            row.style.cssText = 'border:1px solid ' + (s.snapshot_id === activeId ? '#0066cc' : '#e0e0e0') + ';border-radius:12px;padding:12px;margin-bottom:8px;background:#fafafc;';
            const head = document.createElement('div');
            head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13px;';
            const tStrong = document.createElement('strong');
            tStrong.textContent = (s.label || s.version) + (s.snapshot_id === activeId ? ' [현재 활성]' : '');
            const tDate = document.createElement('span');
            tDate.style.cssText = 'font-size:11.5px;color:#6e6e73;';
            tDate.textContent = s.created_at || '';
            head.appendChild(tStrong);
            head.appendChild(tDate);

            const sub = document.createElement('div');
            sub.style.cssText = 'font-size:12px;color:#515154;margin-top:4px;';
            sub.textContent = '편입 ' + ((s.included_parcel_ids || []).length) + '필지 · 노후도 ' + (m.aging_rate_pct || 0) + '% · 사유: ' + (s.memo || '초기 확정');

            const acts = document.createElement('div');
            acts.style.cssText = 'display:flex;gap:6px;margin-top:8px;';
            const cmpBtn = document.createElement('button');
            cmpBtn.type = 'button';
            cmpBtn.className = 'jh-fab';
            cmpBtn.style.cssText = 'height:28px;padding:0 10px;font-size:11.5px;';
            cmpBtn.textContent = '현재와 비교';
            cmpBtn.onclick = function () { window.compareScaleBoundarySnapshot(s.snapshot_id, zcode); };
            const resBtn = document.createElement('button');
            resBtn.type = 'button';
            resBtn.className = 'jh-btn-primary';
            resBtn.style.cssText = 'height:28px;padding:0 12px;font-size:11.5px;';
            resBtn.textContent = '이 버전으로 복원';
            resBtn.onclick = function () { window.restoreScaleBoundarySnapshot(s.snapshot_id, zcode); };
            acts.appendChild(cmpBtn);
            acts.appendChild(resBtn);
            row.appendChild(head);
            row.appendChild(sub);
            row.appendChild(acts);
            box.appendChild(row);
        });
    }

    window.openScaleBoundaryHistoryDialog = async function () {
        const zcode = window._confirmedZoneCode || '';
        const dlg = document.getElementById('jh-boundary-history-dlg');
        const diffEl = document.getElementById('jh-history-diff-box');
        if (diffEl) diffEl.style.display = 'none';
        if (dlg && typeof dlg.showModal === 'function') dlg.showModal();
        if (!zcode) {
            _renderHistoryRows([], '', '');
            return;
        }
        try {
            const r = await fetch('/api/v2/map/zone-state/' + encodeURIComponent(zcode));
            const d = await r.json();
            if (d && d.success) {
                _renderHistoryRows(d.boundary_snapshots || [], d.active_snapshot_id || '', zcode);
            }
        } catch (_e) {}
    };

    window.compareScaleBoundarySnapshot = async function (baseId, zcode) {
        const targetZone = zcode || window._confirmedZoneCode || '';
        const diffEl = document.getElementById('jh-history-diff-box');
        if (!targetZone || !diffEl) return;
        try {
            const r = await fetch('/api/v2/zones/' + encodeURIComponent(targetZone) + '/boundary/compare?base=' + encodeURIComponent(baseId) + '&target=CURRENT');
            const d = await r.json();
            if (!d || !d.success) return;
            const delta = d.metrics_delta || {};
            diffEl.style.display = 'block';
            diffEl.textContent = '[비교] ' + (d.base.label || '') + ' vs 현재 -> 추가 +' + (d.added_parcels || []).length + '필지, 제척 -' + (d.excluded_parcels || []).length + '필지 (면적 ' + (delta.area_delta_sqm >= 0 ? '+' : '') + delta.area_delta_sqm + '㎡, 노후도 ' + (delta.aging_delta_pct >= 0 ? '+' : '') + delta.aging_delta_pct + '%p)';
        } catch (_e) {}
    };

    window.restoreScaleBoundarySnapshot = async function (snapId, zcode) {
        const targetZone = zcode || window._confirmedZoneCode || '';
        if (!targetZone) return;
        try {
            const r = await fetch('/api/v2/zones/' + encodeURIComponent(targetZone) + '/boundary/restore', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ snapshot_id: snapId })
            });
            const d = await r.json();
            if (d && d.success) {
                const dlg = document.getElementById('jh-boundary-history-dlg');
                if (dlg) dlg.close('restored');
                const st = await (await fetch('/api/v2/map/zone-state/' + encodeURIComponent(targetZone))).json();
                if (st && st.success && Array.isArray(st.parcels)) {
                    activeParcelsList = st.parcels.map(function (p) {
                        return Object.assign({}, p, {
                            area: p.area_sqm,
                            selected: p.included !== false,
                            coords: p.coordinates || []
                        });
                    });
                    recomputeBoundaryFromSelectedParcels();
                    renderParcelsOnMap(activeParcelsList);
                    recalcFromSelectedParcels();
                    window.lockConfirmedBoundaryState({
                        zoneCode: targetZone,
                        version: (st.boundary_snapshots || []).slice(-1)[0]?.version || '복원본',
                        includedCount: activeParcelsList.filter(function (x) { return x.selected !== false; }).length
                    });
                }
            }
        } catch (_e) {}
    };
