
        if (localStorage.getItem('jhub_logged_in') === 'true') {
            document.write('<style>#login-screen { display: none !important; }</style>');
        }
    

                // --- 업로드 기능 ---
                const uploadInput = document.getElementById('upload-input');
                const dropZone = document.getElementById('upload-drop-zone');
                const previewDiv = document.getElementById('upload-preview');
                const previewList = document.getElementById('upload-preview-list');
                const uploadBtn = document.getElementById('upload-btn');
                const uploadStatus = document.getElementById('upload-status');

                // 주차 라벨
                const now = new Date();
                const onejan = new Date(now.getFullYear(),0,1);
                const weekNum = Math.ceil((((now - onejan) / 86400000) + onejan.getDay()+1)/7);
                const weekLabel = document.getElementById('upload-week-label');
                if (weekLabel) weekLabel.textContent = now.getFullYear() + '-W' + String(weekNum).padStart(2,'0');

                // 드래그 앤 드롭
                dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.style.borderColor = '#0066cc'; dropZone.style.background = '#e8f0fe'; });
                dropZone.addEventListener('dragleave', e => { e.preventDefault(); dropZone.style.borderColor = '#d2d2d7'; dropZone.style.background = '#fafafc'; });
                dropZone.addEventListener('drop', e => {
                    e.preventDefault();
                    dropZone.style.borderColor = '#d2d2d7'; dropZone.style.background = '#fafafc';
                    uploadInput.files = e.dataTransfer.files;
                    showPreview(e.dataTransfer.files);
                });

                uploadInput.addEventListener('change', () => showPreview(uploadInput.files));

                function showPreview(files) {
                    if (!files || files.length === 0) { previewDiv.style.display = 'none'; uploadBtn.style.display = 'none'; return; }
                    previewList.innerHTML = '';
                    let totalSize = 0;
                    for (let f of files) {
                        totalSize += f.size;
                        const item = document.createElement('div');
                        item.style.cssText = 'background:#f5f5f7; border:1px solid #e0e0e0; padding:6px 10px; border-radius:4px; font-size:12px; display:flex; align-items:center; gap:6px;';
                        const isImg = f.type.startsWith('image/');
                        item.innerHTML = (isImg ? '🖼️' : '📄') + ' <span>' + f.name + '</span> <span style="color:#999;">(' + (f.size/1024).toFixed(0) + 'KB)</span>';
                        previewList.appendChild(item);
                    }
                    previewDiv.style.display = 'block';
                    uploadBtn.style.display = 'inline-block';
                    uploadStatus.textContent = files.length + '건 선택됨 (총 ' + (totalSize/1024/1024).toFixed(1) + 'MB)';
                }

                async function doUpload() {
                    const files = uploadInput.files;
                    if (!files || files.length === 0) return;

                    uploadBtn.disabled = true;
                    uploadBtn.textContent = '업로드 중...';
                    uploadBtn.style.opacity = '0.6';

                    const formData = new FormData();
                    for (let f of files) { formData.append('files', f); }

                    try {
                        const resp = await fetch('/api/upload', { method: 'POST', body: formData });
                        const data = await resp.json();
                        if (data.success) {
                            uploadStatus.innerHTML = '<span style="color:#00cc66; font-weight:bold;">✅ ' + data.message + '</span>';
                            uploadInput.value = '';
                            previewDiv.style.display = 'none';
                            uploadBtn.style.display = 'none';
                            loadUploadedImages();
                        } else {
                            uploadStatus.innerHTML = '<span style="color:red;">❌ ' + data.message + '</span>';
                        }
                    } catch(e) {
                        uploadStatus.innerHTML = '<span style="color:red;">❌ 서버 통신 오류</span>';
                    }
                    uploadBtn.disabled = false;
                    uploadBtn.textContent = '📤 업로드 하기';
                    uploadBtn.style.opacity = '1';
                }

                // --- 갤러리 로드 ---
                // --- 갤러리 로드 ---
                async function loadUploadedImages() {
                    const container = document.getElementById('gallery-container');
                    try {
                        const resp = await fetch('/api/uploads');
                        const data = await resp.json();
                        if (!data || data.length === 0) {
                            container.innerHTML = '<p style="color:#999; text-align:center; padding:20px;">아직 업로드된 파일이 없습니다.</p>';
                            return;
                        }
                        
                        const isMaster = localStorage.getItem('jhub_is_master') === 'true';
                        
                        if (isMaster) {
                            document.getElementById('btn-run-ocr-all').style.display = 'inline-block';
                            document.getElementById('btn-revert-all').style.display = 'inline-block';
                            document.getElementById('btn-approve-all').style.display = 'inline-block';
                        }
                        
                        let html = '<table style="width:100%; border-collapse:collapse; font-size:13px;">';
                        html += '<tr style="border-bottom:2px solid #000; background:#fafafc;">';
                        html += '<th style="text-align:left; padding:10px;">파일명</th>';
                        html += '<th style="text-align:left; padding:10px;">본부(업로더)</th>';
                        html += '<th style="text-align:center; padding:10px;">상태</th>';
                        html += '<th style="text-align:center; padding:10px;">OCR / 승인 (대표이사)</th>';
                        html += '<th style="text-align:center; padding:10px;">미리보기</th>';
                        html += '</tr>';
                        
                        data.forEach(item => {
                            const isImage = /\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(item.filename);
                            const previewBtn = isImage 
                                ? `<button onclick="previewImage('/api/uploads/${item.week}/${item.filename}')" style="background:#f5f5f7; color:#333; border:1px solid #ccc; padding:4px 10px; border-radius:4px; cursor:pointer; font-size:12px;">원문 보기</button>`
                                : '<span style="color:#999; font-size:12px;">PDF</span>';
                                
                            // 상태 뱃지
                            let statusBadge = '<span style="background:#e5e5ea; color:#333; padding:2px 6px; border-radius:12px; font-size:11px;">📥 대기중</span>';
                            if (item.status === 'pending' && item.ocr_text) {
                                statusBadge = '<span style="background:#fff3cd; color:#856404; padding:2px 6px; border-radius:12px; font-size:11px;">⏳ 승인대기</span>';
                            }
                            if (item.status === 'approved') statusBadge = '<span style="background:#d4edda; color:#155724; padding:2px 6px; border-radius:12px; font-size:11px;">✅ 승인완료</span>';
                            if (item.status === 'rejected') statusBadge = `<span style="background:#f8d7da; color:#721c24; padding:2px 6px; border-radius:12px; font-size:11px; cursor:help;" title="${item.reject_reason || '사유 없음'}">❌ 반려됨</span>`;
                            
                            // 관리자 액션
                            let actionBtns = '';
                            if (isMaster) {
                                if (item.status === 'pending' || item.status === 'rejected') {
                                    if (item.ocr_text) {
                                        actionBtns += `<button onclick="openOcrModal('${item.id}', \`/api/uploads/${item.week}/${item.filename}\`)" style="background:#0066cc; color:#fff; border:none; padding:4px 8px; border-radius:4px; margin-right:4px; font-size:11px; cursor:pointer;">🔍 OCR 검토</button>`;
                                        actionBtns += `<button onclick="runOcr('${item.id}')" style="background:#28a745; color:#fff; border:none; padding:4px 8px; border-radius:4px; margin-right:4px; font-size:11px; cursor:pointer;">🔄 다시 추출</button>`;
                                    } else {
                                        actionBtns += `<button onclick="runOcr('${item.id}')" style="background:#28a745; color:#fff; border:none; padding:4px 8px; border-radius:4px; margin-right:4px; font-size:11px; cursor:pointer;">⚡ OCR 추출</button>`;
                                    }
                                } else if (item.status === 'approved') {
                                    actionBtns += `<button onclick="openOcrModal('${item.id}', \`/api/uploads/${item.week}/${item.filename}\`)" style="background:#6c757d; color:#fff; border:none; padding:4px 8px; border-radius:4px; font-size:11px; cursor:pointer;">텍스트 보기</button>`;
                                }
                            } else {
                                if (item.ocr_text) {
                                    actionBtns = `<span style="color:#28a745; font-size:11px;">⚡ 텍스트 추출됨</span>`;
                                } else {
                                    actionBtns = `<span style="color:#999; font-size:11px;">추출 전</span>`;
                                }
                            }
                            
                            html += '<tr style="border-bottom:1px solid #e0e0e0;">';
                            html += `<td style="padding:10px; font-weight:500;">${item.original_name || item.filename}</td>`;
                            html += `<td style="padding:10px; color:#555;">${item.uploader} <br><span style="font-size:10px;color:#999">${item.timestamp}</span></td>`;
                            html += `<td style="padding:10px; text-align:center;">${statusBadge}</td>`;
                            html += `<td style="padding:10px; text-align:center;">${actionBtns}</td>`;
                            html += `<td style="padding:10px; text-align:center;">${previewBtn}</td>`;
                            html += '</tr>';
                        });
                        html += '</table>';
                        container.innerHTML = html;
                    } catch(e) {
                        container.innerHTML = '<p style="color:red; text-align:center;">데이터 로드 실패</p>';
                    }
                }

                function previewImage(src) {
                    const overlay = document.createElement('div');
                    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:99999;display:flex;justify-content:center;align-items:center;cursor:pointer;';
                    overlay.onclick = () => overlay.remove();
                    overlay.innerHTML = '<img src="' + src + '" style="max-width:90vw; max-height:90vh; object-fit:contain; border-radius:4px; box-shadow:0 8px 32px rgba(0,0,0,0.5);">' 
                        + '<div style="position:fixed;top:20px;right:20px;color:#fff;font-size:32px;cursor:pointer;" onclick="this.parentElement.remove()">✕</div>';
                    document.body.appendChild(overlay);
                }
                
                async function runOcr(fileId) {
                    if(!confirm("OCR 엔진(macOS Vision)을 가동하여 텍스트를 추출합니다. 계속하시겠습니까?")) return;
                    
                    try {
                        const resp = await fetch('/api/upload/ocr', {
                            method: 'POST',
                            headers: {'Content-Type': 'application/json'},
                            body: JSON.stringify({id: fileId})
                        });
                        const data = await resp.json();
                        if(data.success) {
                            alert("OCR 추출 완료");
                            loadUploadedImages();
                            if(window._currentOcrFileId === fileId && document.getElementById('ocr-text-area')) {
                                document.getElementById('ocr-text-area').value = data.text;
                            }
                        } else {
                            alert(data.message || "OCR 실패");
                        }
                    } catch(e) {
                        alert("통신 오류: " + e.message);
                    }
                }
                
                async function runOcrAll() {
                    if(!confirm("OCR 추출이 안 된 전체 파일을 일괄 추출하시겠습니까? (API 제한에 유의하세요)")) return;
                    
                    const btn = document.getElementById('btn-run-ocr-all');
                    btn.disabled = true;
                    btn.innerText = "추출 중...";
                    btn.style.opacity = '0.5';
                    
                    try {
                        const resp = await fetch('/api/upload/ocr_fix_all', { method: 'POST' });
                        const data = await resp.json();
                        if(data.success) {
                            alert("일괄 추출이 완료되었습니다.");
                            loadUploadedImages();
                        } else {
                            alert("일부 실패: " + JSON.stringify(data.results));
                            loadUploadedImages();
                        }
                    } catch(e) {
                        alert("통신 오류: " + e.message);
                    } finally {
                        btn.disabled = false;
                        btn.innerText = "전체 미추출건 일괄 추출";
                        btn.style.opacity = '1';
                    }
                }

                async function approveAll() {
                    if(!confirm("추출된 모든 '승인대기' 건을 일괄 승인하고 AI 파싱을 진행하시겠습니까? (AI 분석에 약 10~20초가 소요됩니다)")) return;
                    
                    const btn = document.getElementById('btn-approve-all');
                    btn.disabled = true;
                    btn.innerText = "일괄 승인 및 AI 변환 중...";
                    btn.style.opacity = '0.5';
                    
                    try {
                        const resp = await fetch('/api/upload/approve_all', { method: 'POST' });
                        const data = await resp.json();
                        if(data.success) {
                            alert(`일괄 승인 및 AI 변환이 완료되었습니다. (성공: ${data.success_count}건, 실패: ${data.failed_count}건)\\n'승인 완료' 탭에서 결과를 확인해주세요.`);
                            loadUploadedImages();
                            loadApprovedContent();
                        } else {
                            alert("일괄 승인 중 오류가 발생했습니다: " + data.message);
                        }
                    } catch(e) {
                        alert("통신 오류: " + e.message);
                    } finally {
                        if(btn) {
                            btn.disabled = false;
                            btn.innerText = "전체 승인대기건 일괄 승인";
                            btn.style.opacity = '1';
                        }
                    }
                }

                async function revertAllApproved() {
                    if(!confirm("기존에 승인된 모든 건을 다시 '승인대기' 상태로 전환하시겠습니까? (이후 다시 일괄 승인하여 템플릿을 최신화할 수 있습니다.)")) return;
                    try {
                        const resp = await fetch('/api/upload/revert_all_approved', {method: 'POST'});
                        const data = await resp.json();
                        alert(data.message);
                        loadUploadedImages();
                    } catch(e) {
                        alert("서버 통신 오류");
                    }
                }

                // OCR 모달 데이터 캐싱용
                window._currentOcrFileId = null;

                async function openOcrModal(fileId, imgSrc) {
                    // 데이터 페치
                    const resp = await fetch('/api/uploads');
                    const data = await resp.json();
                    const item = data.find(e => e.id === fileId);
                    if(!item) return;
                    
                    window._currentOcrFileId = fileId;
                    
                    const isMaster = localStorage.getItem('jhub_is_master') === 'true';
                    
                    const overlay = document.createElement('div');
                    overlay.id = 'ocr-modal-overlay';
                    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:99998;display:flex;justify-content:center;align-items:center;';
                    
                    let html = `
                    <div style="background:#fff; width:90%; max-width:1200px; height:85vh; border-radius:12px; display:flex; flex-direction:column; box-shadow:0 10px 40px rgba(0,0,0,0.2); overflow:hidden;">
                        <!-- 헤더 -->
                        <div style="padding:16px 24px; border-bottom:1px solid #e0e0e0; display:flex; justify-content:space-between; align-items:center; background:#fafafc;">
                            <h2 style="margin:0; font-size:18px;">🔍 OCR 검토 및 승인: ${item.original_name || item.filename}</h2>
                            <button onclick="document.getElementById('ocr-modal-overlay').remove()" style="background:none; border:none; font-size:24px; cursor:pointer;">✕</button>
                        </div>
                        
                        <!-- 본문 2단 분할 -->
                        <div style="display:flex; flex:1; overflow:hidden;">
                            <!-- 좌측: 원본 이미지 -->
                            <div style="flex:1; border-right:1px solid #e0e0e0; background:#f5f5f7; display:flex; justify-content:center; align-items:center; padding:16px; overflow:auto;">
                                <img src="${imgSrc}" style="max-width:100%; max-height:100%; object-fit:contain; border:1px solid #ccc; box-shadow:0 4px 12px rgba(0,0,0,0.1);">
                            </div>
                            
                            <!-- 우측: 추출 텍스트 -->
                            <div style="flex:1; display:flex; flex-direction:column; padding:16px;">
                                <div style="margin-bottom:8px; font-weight:600; font-size:14px; display:flex; justify-content:space-between; align-items:center;">
                                    <span>📝 추출된 텍스트 (수정 가능)</span>
                                    <div>
                                        ${isMaster && item.status !== 'approved' ? `<button onclick="runOcr('${item.id}')" style="background:#17a2b8; color:#fff; border:none; padding:4px 12px; border-radius:4px; font-size:12px; cursor:pointer; margin-right:4px;">🔄 다시 추출</button>` : ''}
                                        ${isMaster && item.status !== 'approved' ? `<button onclick="saveOcrText()" style="background:#0066cc; color:#fff; border:none; padding:4px 12px; border-radius:4px; font-size:12px; cursor:pointer;">임시 저장</button>` : ''}
                                    </div>
                                </div>
                                <textarea id="ocr-text-area" style="flex:1; width:100%; padding:12px; border:1px solid #ccc; border-radius:6px; font-family:inherit; font-size:14px; line-height:1.6; resize:none;" ${isMaster && item.status !== 'approved' ? '' : 'readonly'}>${item.ocr_text || ''}</textarea>
                            </div>
                        </div>
                        
                        <!-- 푸터 (승인/반려) -->
                        <div style="padding:16px 24px; border-top:1px solid #e0e0e0; display:flex; justify-content:flex-end; gap:12px; background:#fafafc;">
                            ${isMaster && item.status !== 'approved' ? `
                                <input type="text" id="reject-reason" placeholder="반려 사유 입력..." style="padding:8px 12px; border:1px solid #ccc; border-radius:4px; width:200px;">
                                <button onclick="changeStatus('${item.id}', 'rejected')" style="background:#fff; color:#dc3545; border:1px solid #dc3545; padding:8px 24px; border-radius:6px; font-weight:bold; cursor:pointer;">❌ 반려</button>
                                <button onclick="changeStatus('${item.id}', 'approved')" style="background:#28a745; color:#fff; border:none; padding:8px 24px; border-radius:6px; font-weight:bold; cursor:pointer;">✅ 텍스트 확정 및 승인</button>
                            ` : `
                                <button onclick="document.getElementById('ocr-modal-overlay').remove()" style="background:#e5e5ea; color:#333; border:none; padding:8px 24px; border-radius:6px; font-weight:bold; cursor:pointer;">닫기</button>
                            `}
                        </div>
                    </div>
                    `;
                    
                    overlay.innerHTML = html;
                    document.body.appendChild(overlay);
                }
                
                async function saveOcrText() {
                    if(!window._currentOcrFileId) return;
                    const text = document.getElementById('ocr-text-area').value;
                    
                    try {
                        const resp = await fetch('/api/upload/update_text', {
                            method: 'POST',
                            headers: {'Content-Type': 'application/json'},
                            body: JSON.stringify({id: window._currentOcrFileId, text: text})
                        });
                        const data = await resp.json();
                        if(data.success) {
                            alert("텍스트가 임시 저장되었습니다.");
                            loadUploadedImages();
                        }
                    } catch(e) {
                        alert("저장 실패");
                    }
                }
                
                async function changeStatus(fileId, newStatus) {
                    // 승인 시 텍스트도 같이 저장
                    if (newStatus === 'approved') {
                        const text = document.getElementById('ocr-text-area').value;
                        await fetch('/api/upload/update_text', {
                            method: 'POST',
                            headers: {'Content-Type': 'application/json'},
                            body: JSON.stringify({id: fileId, text: text})
                        });
                    }
                    
                    const reasonInput = document.getElementById('reject-reason');
                    const reason = reasonInput ? reasonInput.value : '';
                    
                    if (newStatus === 'rejected' && !reason.trim()) {
                        alert("반려 사유를 입력해주세요.");
                        return;
                    }
                    
                    try {
                        const resp = await fetch('/api/upload/status', {
                            method: 'POST',
                            headers: {'Content-Type': 'application/json'},
                            body: JSON.stringify({id: fileId, status: newStatus, reject_reason: reason})
                        });
                        const data = await resp.json();
                        if(data.success) {
                            document.getElementById('ocr-modal-overlay').remove();
                            loadUploadedImages();
                        } else {
                            alert(data.message || "처리 실패");
                        }
                    } catch(e) {
                        alert("서버 오류");
                    }
                }

                // 갤러리는 접힘 상태이므로 자동 로드 안 함
                // setTimeout(loadUploadedImages, 500);
                

                async function submitFeedback() {
                    const project = document.getElementById('fb-project').value.trim();
                    const content = document.getElementById('fb-content').value.trim();
                    const isAnonymous = document.getElementById('fb-anonymous').checked;
                    const statusEl = document.getElementById('fb-status');

                    if (!content) {
                        statusEl.style.color = 'red';
                        statusEl.innerText = '피드백 내용을 입력해주세요.';
                        statusEl.style.display = 'block';
                        return;
                    }

                    try {
                        const response = await fetch('/api/feedback', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                project_name: project,
                                content: content,
                                is_anonymous: isAnonymous
                            })
                        });
                        const data = await response.json();
                        if (data.success) {
                            document.getElementById('fb-project').value = '';
                            document.getElementById('fb-content').value = '';
                            document.getElementById('fb-anonymous').checked = false;
                            statusEl.style.color = '#00cc66';
                            statusEl.innerText = '✅ 대표이사님께 안전하게 직접 전달되었습니다!';
                            statusEl.style.display = 'block';
                            setTimeout(() => { statusEl.style.display = 'none'; }, 5000);
                        } else {
                            statusEl.style.color = 'red';
                            statusEl.innerText = '오류: ' + data.message;
                            statusEl.style.display = 'block';
                        }
                    } catch (e) {
                        statusEl.style.color = 'red';
                        statusEl.innerText = '서버 통신 오류가 발생했습니다.';
                        statusEl.style.display = 'block';
                    }
                }
                

                async function loadSubmissionStatus() {
                    const container = document.getElementById('submission-dashboard');
                    try {
                        const resp = await fetch('/api/uploads');
                        const data = await resp.json();
                        
                        const depts = ['디자인본부', '도시개발본부', '도시재생본부', '전략 계획본부', '삼정건축', '도시계획본부', '전략기획본부', 'QC팀', 'CM및감리본부', '경영관리본부'];
                        const now = new Date();
                        const onejan = new Date(now.getFullYear(),0,1);
                        const wn = Math.ceil((((now - onejan) / 86400000) + onejan.getDay()+1)/7);
                        const currentWeek = now.getFullYear() + '-W' + String(wn).padStart(2,'0');
                        
                        // 현재 주차 업로드 필터
                        const thisWeek = Array.isArray(data) ? data.filter(d => d.week === currentWeek) : [];
                        
                        // 업로더별 그룹
                        const byUploader = {};
                        thisWeek.forEach(item => {
                            if (!byUploader[item.uploader]) byUploader[item.uploader] = [];
                            byUploader[item.uploader].push(item);
                        });
                        
                        let html = '<table style="width:100%; border-collapse:collapse; font-size:14px;">';
                        html += '<tr style="border-bottom:2px solid #000;"><th style="text-align:left;padding:10px;">업로더</th><th style="text-align:center;padding:10px;">파일 수</th><th style="text-align:left;padding:10px;">최근 업로드</th><th style="text-align:center;padding:10px;">상태</th></tr>';
                        
                        const uploaders = Object.keys(byUploader);
                        if (uploaders.length === 0) {
                            html += '<tr><td colspan="4" style="padding:20px; text-align:center; color:#999;">이번 주차 (' + currentWeek + ') 아직 업로드된 파일이 없습니다.</td></tr>';
                        } else {
                            uploaders.forEach(name => {
                                const files = byUploader[name];
                                const latest = files.sort((a,b) => b.timestamp.localeCompare(a.timestamp))[0];
                                html += '<tr style="border-bottom:1px solid #e0e0e0;">';
                                html += '<td style="padding:10px;"><strong>' + name + '</strong></td>';
                                html += '<td style="padding:10px; text-align:center;">' + files.length + '건</td>';
                                html += '<td style="padding:10px; color:#7a7a7a;">' + latest.timestamp + '</td>';
                                html += '<td style="padding:10px; text-align:center;"><span style="color:#00cc66; font-weight:bold;">✅ 제출</span></td>';
                                html += '</tr>';
                            });
                        }
                        html += '</table>';
                        container.innerHTML = html;
                    } catch(e) {
                        container.innerHTML = '<p style="color:red;">로드 실패</p>';
                    }
                }
                setTimeout(loadSubmissionStatus, 800);
                

                function unlockWeekly() {
                    document.getElementById("weekly-lock-screen").style.display = "none";
                    document.getElementById("weekly-admin-view").style.display = "block";
                    window.scrollTo(0,0);
                }

                async function publishWeeklyReport() {
                    const btn = document.getElementById('publish-btn');
                    const logArea = document.getElementById('publish-log-area');
                    const logPre = document.getElementById('publish-log');
                    
                    btn.disabled = true;
                    btn.textContent = '⏳ 파이프라인 실행 중...';
                    btn.style.opacity = '0.6';
                    btn.style.cursor = 'not-allowed';
                    logArea.style.display = 'block';
                    logPre.textContent = '파이프라인 시작 대기 중...\n';

                    try {
                        const resp = await fetch('/api/publish', { method: 'POST' });
                        const data = await resp.json();
                        
                        if (!data.success) {
                            logPre.textContent = '❌ ' + data.message;
                            btn.disabled = false;
                            btn.textContent = '🚀 최종 승인 및 발행 (Publish)';
                            btn.style.opacity = '1';
                            btn.style.cursor = 'pointer';
                            return;
                        }

                        // 폴링으로 진행 상황 실시간 표시
                        const pollInterval = setInterval(async () => {
                            try {
                                const sr = await fetch('/api/publish/status');
                                const sd = await sr.json();
                                logPre.textContent = sd.log || '실행 중...';
                                logPre.scrollTop = logPre.scrollHeight;
                                
                                if (!sd.running) {
                                    clearInterval(pollInterval);
                                    if (sd.result === 'success') {
                                        btn.textContent = '✅ 포털 업데이트 완료!';
                                        btn.style.background = '#00cc66';
                                        btn.style.boxShadow = 'none';
                                        setTimeout(() => {
                                            if (confirm('포털이 성공적으로 갱신되었습니다. 페이지를 새로고침하시겠습니까?')) {
                                                location.reload();
                                            }
                                        }, 1000);
                                    } else {
                                        btn.textContent = '⚠️ 일부 실패 — 로그 확인';
                                        btn.style.background = '#e30000';
                                    }
                                    setTimeout(() => {
                                        btn.disabled = false;
                                        btn.textContent = '🚀 최종 승인 및 발행 (Publish)';
                                        btn.style.background = '#0066cc';
                                        btn.style.opacity = '1';
                                        btn.style.cursor = 'pointer';
                                        btn.style.boxShadow = '0 4px 12px rgba(0,102,204,0.3)';
                                    }, 10000);
                                }
                            } catch(e) { /* ignore polling errors */ }
                        }, 2000);

                    } catch(e) {
                        logPre.textContent = '🚨 서버 통신 오류: ' + e.message;
                        btn.disabled = false;
                        btn.textContent = '🚀 최종 승인 및 발행 (Publish)';
                        btn.style.opacity = '1';
                        btn.style.cursor = 'pointer';
                    }
                }

                // ═══════════════════════════════════════════════════════════
                // 📄 승인 완료 콘텐츠 본부별 탭 뷰 + 검색
                // ═══════════════════════════════════════════════════════════

                let _approvedData = {};
                let _activeDept = '전체';

                async function loadApprovedContent() {
                    const container = document.getElementById('approved-content-container');
                    const tabNav = document.getElementById('dept-tab-nav');
                    try {
                        const resp = await fetch('/api/approved_content');
                        const data = await resp.json();
                        if (!data.success || data.total_count === 0) {
                            container.innerHTML = '<p style="color:#999; text-align:center; padding:40px;">아직 승인된 콘텐츠가 없습니다. 갤러리에서 OCR 추출 후 승인해 주세요.</p>';
                            tabNav.innerHTML = '';
                            return;
                        }
                        _approvedData = data.departments;
                        const FIXED_DEPTS = ['디자인본부', '도시개발본부', '도시재생본부', '전략계획본부', '삼정건축', '도시계획본부', 'QC팀', 'CM및감리본부', '경영관리본부'];
                        let tabHtml = `<button class="dept-tab" onclick="switchDeptTab('전체')" style="padding:6px 14px; border:1px solid #0066cc; background:#0066cc; color:#fff; font-size:12px; font-weight:600; cursor:pointer; border-radius:9999px;">전체 (${data.total_count})</button>`;
                        FIXED_DEPTS.forEach(dept => {
                            const count = _approvedData[dept] ? _approvedData[dept].length : 0;
                            if (count > 0 || true) { // Always show tabs to enforce order, or change '|| true' to hide empty
                                tabHtml += `<button class="dept-tab" onclick="switchDeptTab('${dept}')" style="padding:6px 14px; border:1px solid #d2d2d7; background:#fff; color:#333; font-size:12px; font-weight:600; cursor:pointer; border-radius:9999px;">${dept} (${count})</button>`;
                            }
                        });
                        tabHtml += `<button class="dept-tab" onclick="switchDeptTab('회의록')" style="padding:6px 14px; border:1px solid #d2d2d7; background:#fff; color:#333; font-size:12px; font-weight:600; cursor:pointer; border-radius:9999px;">통합 회의록</button>`;
                        tabNav.innerHTML = tabHtml;
                        _activeDept = '전체';
                        renderApprovedCards('전체');
                    } catch(e) {
                        container.innerHTML = '<p style="color:red; text-align:center;">데이터 로드 실패</p>';
                    }
                }

                function switchDeptTab(dept) {
                    _activeDept = dept;
                    document.querySelectorAll('.dept-tab').forEach(btn => {
                        const match = (deptFilter === '전체' && btn.textContent.startsWith('전체')) || btn.textContent.includes(dept);
                        if (match) {
                            btn.style.background = '#0066cc';
                            btn.style.color = 'white';
                        } else {
                            btn.style.background = '#f5f5f7';
                            btn.style.color = '#333';
                        }
                    });
                    
                    renderApprovedCards(dept);
                }

                function renderApprovedCards(deptFilter = '전체') {
                    const container = document.getElementById('approved-content-container');
                    
                    let allItems = [];
                    if (window._approvedData) {
                        Object.values(window._approvedData).forEach(arr => {
                            if (Array.isArray(arr)) {
                                allItems.push(...arr);
                            }
                        });
                    }

                    if (allItems.length === 0) {
                        container.innerHTML = '<div style="padding: 40px; text-align: center; color: #999;">승인된 항목이 없습니다. (상단의 추출 대기열을 승인해주세요)</div>';
                        return;
                    }

                    const grouped = {};
                    let globalMeetings = [];
                    allItems.forEach(item => {
                        if (item.uploader === '회의록' || item.category === '회의록' || item.uploader === '통합 회의록' || item.department === '회의록') {
                            globalMeetings.push(item);
                        } else {
                            if (!grouped[item.uploader]) grouped[item.uploader] = [];
                            grouped[item.uploader].push(item);
                        }
                    });

                    let html = '<div class="page-table" style="background: #fff; padding: 20px;">';
                    const FIXED_DEPTS = ['디자인본부', '도시개발본부', '도시재생본부', '전략계획본부', '삼정건축', '도시계획본부', '전략기획본부', 'QC팀', 'CM및감리본부', '경영관리본부'];

                    
                    FIXED_DEPTS.forEach(deptName => {
                        if (deptFilter !== '전체' && deptFilter !== deptName) return;
                        
                        const deptItems = grouped[deptName];
                        if (!deptItems) return; // Skip if no items for this dept
                        
                        html += `<div id="dept-section-${deptName}" style="margin-bottom:40px;">
                            <h2 id="dept-heading-${deptName}" style="font-size:20px; font-weight:700; color:#1d1d1f; border-bottom:2px solid #1d1d1f; padding-bottom:8px; margin-bottom:20px; scroll-margin-top:120px;">
                                ${deptName} <span style="font-size:13px; color:#7a7a7a; font-weight:400;">(${deptItems.length}건)</span>
                            </h2>`;
                            
                        let scheduleRows = '';
                        let customHtmlTables = '';
                        let unparsedCards = '';
                        
                        deptItems.forEach(item => {
                            if (!item.parsed_data || item.parsed_data.error) {
                                let displayText = item.text.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\\n/g, '<br>');
                                unparsedCards += `<div class="report-card" style="background:#fafafc; border:1px solid #e0e0e0; border-radius:12px; padding:16px; margin-bottom:10px;">
                                    <div style="font-weight:600; color:#0066cc; margin-bottom:8px;">📄 ${item.filename} <span style="color:#e53e3e; font-size:12px;">(표 자동 변환 실패 - 원문)</span></div>
                                    <div style="font-size:13px; line-height:1.7;">${displayText}</div>
                                </div>`;
                                return;
                            }
                            
                            const parsed = item.parsed_data;
                            if (parsed.html_table) {
                                // New format: exact HTML table injection
                                customHtmlTables += `<h3 style="font-size:15px; color:#0066cc; margin-top:20px; margin-bottom:10px; border-left:4px solid #0066cc; padding-left:10px;">${item.filename.replace(/\\.[^/.]+$/, "")}</h3>`;
                                customHtmlTables += `<div class="custom-injected-table" style="margin-bottom:20px; overflow-x:auto;">${parsed.html_table}</div>`;
                            } else if (parsed.type === 'schedule' && parsed.rows) {
                                // Backward compatibility
                                parsed.rows.forEach(r => {
                                    scheduleRows += `<tr>
                                        <td style="text-align:center;">${r.team || ''}</td>
                                        <td style="text-align:center;">${r.no || '-'}</td>
                                        <td style="text-align:center;">${r.category || ''}</td>
                                        <td style="font-weight:600;">${r.project_name || ''}</td>
                                        <td style="white-space:pre-line;">${r.stakeholders || ''}</td>
                                        <td>${(r.main_tasks || '').replace(/\\n/g, '<br>')}</td>
                                        <td>${(r.considerations || '').replace(/\\n/g, '<br>')}</td>
                                        <td>${(r.future_plans || '').replace(/\\n/g, '<br>')}</td>
                                        <td style="white-space:pre-line;">${r.note || ''}</td>
                                    </tr>`;
                                });
                            }
                        });
                        
                        const applyHighlight = (text) => {
                            if (!searchTerm) return text;
                            const regex = new RegExp(`(${searchTerm.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')})`, 'gi');
                            return text.replace(regex, '<mark style="background:#ffeb3b;padding:0 2px;">$1</mark>');
                        };

                        if (customHtmlTables) {
                            html += applyHighlight(customHtmlTables);
                        }

                        if (scheduleRows) {
                            html += `<h3 style="font-size:15px; color:#0066cc; margin-top:20px; margin-bottom:10px; border-left:4px solid #0066cc; padding-left:10px;">주간 업무 계획 (구버전 양식)</h3>
                            <table style="width:100%; border-collapse:collapse; font-size:12px; margin-bottom:20px;">
                                <thead>
                                    <tr>
                                        <th style="width:7%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">팀명</th>
                                        <th style="width:4%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">순번</th>
                                        <th style="width:7%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">구분</th>
                                        <th style="width:13%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">프로젝트명</th>
                                        <th style="width:13%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">발주처/시공사</th>
                                        <th style="width:23%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">주요 업무 내용</th>
                                        <th style="width:12%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">고려사항</th>
                                        <th style="width:15%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">향후 진행방향</th>
                                        <th style="width:6%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">비고</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${applyHighlight(scheduleRows)}
                                </tbody>
                            </table>`;
                        }
                        
                        if (unparsedCards) {
                            html += `<div style="margin-top:20px;">${applyHighlight(unparsedCards)}</div>`;
                        }
                        
                        html += `</div>`;
                    });

                    // -----------------------------------------------------
                    // 통합 회의록 렌더링 (글로벌)
                    // -----------------------------------------------------
                    if (globalMeetings.length > 0 && (deptFilter === '전체' || deptFilter === '회의록')) {
                        html += `<div id="dept-section-통합 회의록" style="margin-bottom:40px; margin-top: 40px;">
                            <h2 id="dept-heading-통합 회의록" style="font-size:20px; font-weight:700; color:#1d1d1f; border-bottom:2px solid #1d1d1f; padding-bottom:8px; margin-bottom:20px; scroll-margin-top:120px;">
                                📝 통합 회의록 <span style="font-size:13px; color:#7a7a7a; font-weight:400;">(${globalMeetings.length}건)</span>
                            </h2>`;
                            
                            let globalMeetingHtmlTable = '';
                            let globalMeetingRows = '';

                        globalMeetings.forEach(item => {
                            if (item.parsed_data && item.parsed_data.html_table) {
                                globalMeetingHtmlTable += `<h3 style="font-size:15px; color:#0066cc; margin-top:20px; margin-bottom:10px; border-left:4px solid #0066cc; padding-left:10px;">${item.department} - ${item.filename.replace(/\\.[^/.]+$/, "")}</h3>`;
                                globalMeetingHtmlTable += `<div class="custom-injected-table" style="margin-bottom:20px; overflow-x:auto;">${item.parsed_data.html_table}</div>`;
                            } else if (item.parsed_data && item.parsed_data.rows) {
                                item.parsed_data.rows.forEach(r => {
                                    globalMeetingRows += `<tr>
                                        <td style="font-weight:600; text-align:center;">${r.date_place || ''}</td>
                                        <td style="text-align:center;">${(r.attendees || '').replace(/\\n/g, '<br>')}</td>
                                        <td style="color:#1d1d1f; font-weight:600;">${(r.agenda || '').replace(/\\n/g, '<br>')}</td>
                                        <td>${(r.decisions || '').replace(/\\n/g, '<br>')}</td>
                                        <td style="font-size:11px; color:#888; text-align:center;">${item.department}</td>
                                    </tr>`;
                                });
                            } else {
                                let displayText = item.text ? item.text.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\\n/g, '<br>') : '';
                                globalMeetingRows += `<tr><td colspan="5" style="padding:16px;">
                                    <div style="font-weight:600; color:#0066cc; margin-bottom:8px;">📄 ${item.filename} <span style="color:#e53e3e; font-size:12px;">(표 자동 변환 실패 - 원문)</span></div>
                                    <div style="font-size:13px; line-height:1.7;">${displayText}</div>
                                </td></tr>`;
                            }
                        });

                        const applyHighlight = (text) => {
                            if (!searchTerm) return text;
                            const regex = new RegExp(`(${searchTerm.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')})`, 'gi');
                            return text.replace(regex, '<mark style="background:#ffeb3b;padding:0 2px;">$1</mark>');
                        };

                        if (globalMeetingHtmlTable) {
                            html += applyHighlight(globalMeetingHtmlTable);
                        }

                        if (globalMeetingRows) {
                            html += `<h3 style="font-size:15px; color:#0066cc; margin-top:20px; margin-bottom:10px; border-left:4px solid #0066cc; padding-left:10px;">통합 회의록 (구버전 양식)</h3>
                            <table style="width:100%; border-collapse:collapse; font-size:12px; margin-bottom:20px;">
                                <thead>
                                    <tr>
                                        <th style="width:15%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">일시 / 장소</th>
                                        <th style="width:15%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">참석자</th>
                                        <th style="width:25%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">주요 안건</th>
                                        <th style="width:35%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">회의 내용 및 결정(특기)사항</th>
                                        <th style="width:10%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">제출처</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${applyHighlight(globalMeetingRows)}
                                </tbody>
                            </table>`;
                        }
                        html += `</div>`;
                    }
                    
                    html += '</div>';
                    
                    // Add basic table CSS if not already present
                    html = `<style>
                        #approved-content-container table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 20px; }
                        #approved-content-container table td, #approved-content-container table th { padding: 8px 10px; border: 1px solid #e0e0e0; vertical-align: middle; word-break: keep-all; }
                        #approved-content-container table th { text-align: center; background: #fafafc; font-weight: 600; }
                        @media print { #approved-content-container { background: #fff !important; } }
                    </style>` + html;
                    
                    container.innerHTML = html;
                }

                function filterReportCards() {
                    renderApprovedCards(_activeDept);
                    // 검색어가 있으면 첫 번째 매칭으로 스크롤
                    const searchTerm = document.getElementById('report-search-input')?.value;
                    if (searchTerm && searchTerm.length >= 2) {
                        _matchIndex = -1;
                        setTimeout(() => {
                            const firstMark = document.querySelector('#approved-content-container mark');
                            if (firstMark) {
                                firstMark.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                firstMark.style.transition = 'background 0.3s';
                                firstMark.style.background = '#ff6b6b';
                                setTimeout(() => { firstMark.style.background = '#ffeb3b'; }, 500);
                            }
                        }, 150);
                    }
                }

                let _matchIndex = -1;
                function scrollToNextMatch() {
                    const marks = document.querySelectorAll('#approved-content-container mark');
                    if (marks.length === 0) return;
                    _matchIndex = (_matchIndex + 1) % marks.length;
                    // 이전 하이라이트 초기화
                    marks.forEach(m => m.style.background = '#ffeb3b');
                    const target = marks[_matchIndex];
                    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    target.style.transition = 'background 0.3s';
                    target.style.background = '#ff6b6b';
                    setTimeout(() => { target.style.background = '#ffeb3b'; }, 600);
                }

                function toggleGallery() {
                    const el = document.getElementById('gallery-section');
                    if (el.style.display === 'none') {
                        el.style.display = 'block';
                        el.scrollIntoView({behavior:'smooth'});
                        loadUploadedImages();
                    } else {
                        el.style.display = 'none';
                    }
                }

                // 페이지 로딩 시 승인 콘텐츠 자동 로드
                document.addEventListener('DOMContentLoaded', () => {
                    loadApprovedContent();
                });
            


    // ── Login ──
    async function attemptLogin() {
        const name = document.getElementById("login-name").value.trim();
        const pass = document.getElementById("login-pass").value.trim();
        const err = document.getElementById("login-error");
        const btn = document.querySelector('.login-card button');
        if (!name || !pass) { err.textContent = '이름과 비밀번호를 입력해주세요.'; err.style.display = 'block'; return; }
        btn.disabled = true; btn.textContent = '로그인 중...';
        try {
            const resp = await fetch('/api/login', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name, password: pass}) });
            const data = await resp.json();
            if (data.success) {
                localStorage.setItem('jhub_logged_in', 'true');
                localStorage.setItem('jhub_user_name', data.name);
                document.getElementById('user-profile-name').textContent = data.name + ' 님';
                if (data.isMaster) {
                    localStorage.setItem('jhub_is_master', 'true');
                    document.getElementById('btn-master').style.display = 'inline-block';
                } else {
                    localStorage.removeItem('jhub_is_master');
                }
                document.getElementById('login-screen').style.display = 'none';
            } else {
                err.textContent = data.message || '이름 또는 비밀번호가 일치하지 않습니다.';
                err.style.display = 'block';
            }
        } catch(e) {
            err.textContent = '서버에 연결할 수 없습니다.';
            err.style.display = 'block';
        }
        btn.disabled = false; btn.textContent = '로그인';
    }

    function doLogout() {
        // 1. localStorage 즉시 삭제 (캐시 충돌 방지)
        localStorage.removeItem('jhub_logged_in');
        localStorage.removeItem('jhub_user_name');
        localStorage.removeItem('jhub_is_master');
        localStorage.removeItem('jhub_badge_knowledge_master');
        // 2. SW 캐시 전량 폐기
        if ('caches' in window) { caches.keys().then(ks => ks.forEach(k => caches.delete(k))); }
        // 3. 서버 세션 삭제 후 리다이렉트
        fetch('/api/logout', { method: 'POST', credentials: 'same-origin' })
            .finally(() => { window.location.replace('/'); });
    }
    
    // ── FAB & Modals ──
    let fabOpen = false;
    function toggleFabMenu() {
        fabOpen = !fabOpen;
        document.getElementById('fab-menu').style.display = fabOpen ? 'flex' : 'none';
        document.getElementById('fab-main-btn').style.transform = fabOpen ? 'rotate(45deg)' : 'rotate(0deg)';
    }
    
    function openFeedbackModal() { toggleFabMenu(); document.getElementById('feedback-modal').style.display = 'flex'; }
    function closeFeedbackModal() { document.getElementById('feedback-modal').style.display = 'none'; document.getElementById('fb-content').value = ''; }
    
    function openDeptUpdateModal() { toggleFabMenu(); document.getElementById('dept-update-modal').style.display = 'flex'; }
    function closeDeptUpdateModal() { document.getElementById('dept-update-modal').style.display = 'none'; document.getElementById('du-content').value = ''; }
    
    // FAB 건의사항 제출
    async function submitFabFeedback() {
        const type = document.getElementById('fb-type').value;
        const content = document.getElementById('fb-content').value.trim();
        if(!content) { alert('내용을 입력해주세요.'); return; }
        
        try {
            const res = await fetch('/api/feedback', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({feedback_type: type, content: content}) });
            const data = await res.json();
            if(data.success) { alert('건의사항이 접수되었습니다. 감사합니다.'); closeFeedbackModal(); }
            else { alert(data.message || '오류가 발생했습니다.'); }
        } catch(e) { alert('서버 오류'); }
    }
    
    async function submitDeptUpdate() {
        const content = document.getElementById('du-content').value.trim();
        if(!content) { alert('내용을 입력해주세요.'); return; }
        
        try {
            const res = await fetch('/api/dept_update', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({content: content}) });
            const data = await res.json();
            if(data.success) { location.reload(); }
            else { alert(data.message || '오류가 발생했습니다.'); }
        } catch(e) { alert('서버 오류'); }
    }

    // ── Session Check (서버 세션이 SSOT, localStorage는 보조) ──
    window.addEventListener('DOMContentLoaded', async () => {
        try {
            const resp = await fetch('/api/check_session?t=' + new Date().getTime(), { cache: 'no-store' });
            const data = await resp.json();
            if (data.success) {
                localStorage.setItem('jhub_logged_in', 'true');
                localStorage.setItem('jhub_user_name', data.user_name);
                document.getElementById('login-screen').style.display = 'none';
                document.getElementById('user-profile-name').textContent = data.user_name + ' 님';
                if (data.is_master) {
                    localStorage.setItem('jhub_is_master', 'true');
                    document.getElementById('btn-master').style.display = 'inline-block';
                } else {
                    localStorage.removeItem('jhub_is_master');
                }
                return;
            }
        } catch(e) {
            // 서버 미연결(오프라인) 시에만 localStorage fallback
            if (!navigator.onLine && localStorage.getItem('jhub_logged_in') === 'true') {
                document.getElementById('login-screen').style.display = 'none';
                document.getElementById('user-profile-name').textContent = (localStorage.getItem('jhub_user_name') || '') + ' 님';
                return;
            }
        }
        // 서버가 세션 없다고 응답(401) OR 서버 접속 실패(온라인 상태)
        // → localStorage 정리하고 로그인 화면 표시
        localStorage.removeItem('jhub_logged_in');
        localStorage.removeItem('jhub_user_name');
        localStorage.removeItem('jhub_is_master');
        document.getElementById('login-screen').style.display = 'flex';
    });

    document.addEventListener('DOMContentLoaded', () => {
        document.getElementById("login-pass").addEventListener("keypress", e => { if(e.key === "Enter") attemptLogin(); });
        document.getElementById("login-name").addEventListener("keypress", e => { if(e.key === "Enter") attemptLogin(); });
    });

    // ── Accordion ──
    function toggleAccordion(element) {
        element.closest('.wa-container').classList.toggle('collapsed');
    }

    // ── Print ──
    let _collapsedBeforePrint = [];
    function printCurrentPage() {
        _collapsedBeforePrint = [];
        document.querySelectorAll('.wa-container.collapsed').forEach(el => {
            _collapsedBeforePrint.push(el);
            el.classList.remove('collapsed');
        });
        setTimeout(() => window.print(), 300);
    }
    window.addEventListener('afterprint', () => {
        _collapsedBeforePrint.forEach(el => el.classList.add('collapsed'));
        _collapsedBeforePrint = [];
    });
    // ── Hidden Project Rows Toggle ──
    function toggleHiddenRows(btn) {
        const table = btn.previousElementSibling;
        const rows = table.querySelectorAll('.proj-hidden-row');
        const isHidden = rows[0] && rows[0].style.display === 'none';
        rows.forEach(r => r.style.display = isHidden ? '' : 'none');
        btn.textContent = isHidden ? '▾ 접기' : '▸ 전체 보기';
    }

    // ── Search ──
    let searchTimer = null;
    function toggleSearch() {
        const dd = document.getElementById('search-dropdown');
        dd.classList.toggle('open');
        if (dd.classList.contains('open')) {
            document.getElementById('search-input').focus();
        }
    }
    // 클릭 외부 시 닫기
    document.addEventListener('click', e => {
        const sc = document.querySelector('.search-container');
        if (sc && !sc.contains(e.target)) {
            document.getElementById('search-dropdown').classList.remove('open');
        }
    });
    function doSearch(query) {
        clearTimeout(searchTimer);
        if (!query || query.length < 2) {
            document.getElementById('search-results').innerHTML = '<div class="search-no-result">2글자 이상 입력하세요.</div>';
            return;
        }
        searchTimer = setTimeout(async () => {
            try {
                const resp = await fetch('/api/search?q=' + encodeURIComponent(query));
                const data = await resp.json();
                const container = document.getElementById('search-results');
                if (!data.results || data.results.length === 0) {
                    container.innerHTML = '<div class="search-no-result">검색 결과가 없습니다.</div>';
                    return;
                }
                container.innerHTML = data.results.map(r => {
                    const url = r.url;
                    return `
                    <a href="${url}" class="search-result-item" style="display:block; text-decoration:none; color:inherit;" onclick="document.getElementById('search-dropdown').classList.remove('open');">
                        <div class="search-result-type">${escapeHTML(r.type)}</div>
                        <div class="search-result-title">${escapeHTML(r.title)}</div>
                        <div class="search-result-snippet">${escapeHTML(r.snippet)}</div>
                    </a>`;
                }).join('');
            } catch(e) {
                document.getElementById('search-results').innerHTML = '<div class="search-no-result">검색 중 오류가 발생했습니다.</div>';
            }
        }, 300);
    }
    function escapeHTML(s) { if(!s) return ''; const d=document.createElement('div'); d.textContent=s; return d.innerHTML; }

    // ── Dynamic Week Label (달력 기반, 일요일 시작) ──
    (function() {
        const now = new Date();
        const month = now.getMonth() + 1;
        const day = now.getDate();
        const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
        const firstDayOffset = (firstDay.getDay()) % 7; // Sunday=0
        const week = Math.floor((day + firstDayOffset - 1) / 7) + 1;
        const label = month + '월 ' + week + '주차';
        document.querySelectorAll('.dynamic-week-label').forEach(el => { el.textContent = label; });
    })();

    // ══════════════════════════════════════════════════════
    // 🔑 비밀번호 변경 모달
    // ══════════════════════════════════════════════════════
    function showPasswordChangeModal() {
        // 이미 존재하면 열기
        let modal = document.getElementById('pw-change-modal');
        if (modal) {
            const errEl = document.getElementById('pw-error');
            const okEl = document.getElementById('pw-success');
            if (errEl) { errEl.textContent = ''; errEl.style.display = 'none'; }
            if (okEl) { okEl.textContent = ''; okEl.style.display = 'none'; }
            document.getElementById('pw-current').value = '';
            document.getElementById('pw-new').value = '';
            document.getElementById('pw-confirm').value = '';
            modal.style.display = 'flex';
            return;
        }

        modal = document.createElement('div');
        modal.id = 'pw-change-modal';
        modal.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:10000; display:flex; justify-content:center; align-items:center;';
        modal.innerHTML = `
            <div style="background:#fff; padding:40px; width:380px; border-radius:12px; box-shadow:0 10px 40px rgba(0,0,0,0.2);">
                <h2 style="margin:0 0 16px 0; font-size:20px;">🔑 비밀번호 변경</h2>
                <input type="password" id="pw-current" placeholder="현재 비밀번호" style="width:100%; padding:12px; margin-bottom:12px; border:1px solid #ccc; font-size:16px; box-sizing:border-box;">
                <input type="password" id="pw-new" placeholder="새 비밀번호" style="width:100%; padding:12px; margin-bottom:12px; border:1px solid #ccc; font-size:16px; box-sizing:border-box;">
                <input type="password" id="pw-confirm" placeholder="새 비밀번호 확인" style="width:100%; padding:12px; margin-bottom:12px; border:1px solid #ccc; font-size:16px; box-sizing:border-box;">
                <p id="pw-error" style="color:red; font-size:13px; display:none; margin-bottom:10px;"></p>
                <p id="pw-success" style="color:#28a745; font-size:13px; display:none; margin-bottom:10px;"></p>
                <button onclick="submitPasswordChange()" style="width:100%; padding:14px; background:#0066cc; color:#fff; border:none; font-size:16px; font-weight:bold; cursor:pointer; border-radius:6px;">변경하기</button>
                <button onclick="document.getElementById('pw-change-modal').style.display='none'" style="width:100%; padding:10px; background:#f5f5f7; color:#333; border:1px solid #ccc; font-size:14px; cursor:pointer; border-radius:6px; margin-top:8px;">취소</button>
            </div>
        `;
        document.body.appendChild(modal);
    }

    async function submitPasswordChange() {
        const curr = document.getElementById('pw-current').value.trim();
        const newPw = document.getElementById('pw-new').value.trim();
        const confirm = document.getElementById('pw-confirm').value.trim();
        const errEl = document.getElementById('pw-error');
        const okEl = document.getElementById('pw-success');
        errEl.style.display = 'none'; okEl.style.display = 'none';

        if (!curr || !newPw) {
            errEl.textContent = '비밀번호를 입력해주세요.'; errEl.style.display = 'block'; return;
        }
        if (newPw !== confirm) {
            errEl.textContent = '새 비밀번호가 일치하지 않습니다.'; errEl.style.display = 'block'; return;
        }
        if (newPw.length < 6) {
            errEl.textContent = '비밀번호는 6자 이상이어야 합니다.'; errEl.style.display = 'block'; return;
        }
        try {
            const resp = await fetch('/api/change_password', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({current_password: curr, new_password: newPw})
            });
            const data = await resp.json();
            if (data.success) {
                okEl.textContent = '✅ 비밀번호가 변경되었습니다.'; okEl.style.display = 'block';
                document.getElementById('pw-current').value = '';
                document.getElementById('pw-new').value = '';
                document.getElementById('pw-confirm').value = '';
                setTimeout(() => { document.getElementById('pw-change-modal').style.display = 'none'; }, 1500);
            } else {
                errEl.textContent = data.message || '변경 실패'; errEl.style.display = 'block';
            }
        } catch(e) {
            errEl.textContent = '서버에 연결할 수 없습니다.'; errEl.style.display = 'block';
        }
    }
    

      if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
          navigator.serviceWorker.register('/sw.js?v=12')
            .then(registration => {
              console.log('ServiceWorker registration successful');
            })
            .catch(err => { console.log('Service Worker 등록 실패:', err); });
        });
      }
    

    (function() {
        const params = new URLSearchParams(window.location.search);
        const highlight = params.get('highlight');
        if (!highlight || highlight.length < 2) return;

        const keyword = highlight.trim();
        const keywordLower = keyword.toLowerCase();

        // 0) 숨겨진 프로젝트 행 중 검색어를 포함하는 것을 강제 표시
        document.querySelectorAll('.proj-hidden-row').forEach(row => {
            if (row.textContent.toLowerCase().includes(keywordLower)) {
                row.style.display = '';
            }
        });

        // 1) 접힌 아코디언 중 검색어를 포함하는 것을 펼침
        document.querySelectorAll('.wa-container.collapsed').forEach(container => {
            if (container.textContent.toLowerCase().includes(keywordLower)) {
                container.classList.remove('collapsed');
            }
        });

        // 2) 텍스트 노드를 순회하며 하이라이트 <mark> 삽입
        function walkAndHighlight(root) {
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
            const matches = [];
            while (walker.nextNode()) {
                const node = walker.currentNode;
                const pe = node.parentElement;
                if (pe && ['SCRIPT','STYLE','IFRAME','NOSCRIPT'].includes(pe.tagName)) continue;
                // 숨겨진 요소 내의 텍스트는 건너뜀 (display:none이면서 검색어 미포함)
                if (pe && pe.closest('[style*="display:none"]') && !pe.closest('[style*="display:none"]').textContent.toLowerCase().includes(keywordLower)) continue;
                const idx = node.textContent.toLowerCase().indexOf(keywordLower);
                if (idx !== -1) matches.push({ node, idx });
            }
            return matches;
        }

        const content = document.getElementById('app-content');
        if (!content) return;
        const matches = walkAndHighlight(content);
        if (matches.length === 0) return;

        // 첫 번째 매치에 하이라이트 적용
        let firstHighlight = null;
        for (const m of matches) {
            const node = m.node;
            const text = node.textContent;
            const idx = text.toLowerCase().indexOf(keywordLower);
            if (idx === -1) continue;

            const before = text.substring(0, idx);
            const match = text.substring(idx, idx + keyword.length);
            const after = text.substring(idx + keyword.length);

            const mark = document.createElement('mark');
            mark.className = 'search-highlight';
            mark.textContent = match;

            const parent = node.parentNode;
            const frag = document.createDocumentFragment();
            if (before) frag.appendChild(document.createTextNode(before));
            frag.appendChild(mark);
            if (after) frag.appendChild(document.createTextNode(after));
            parent.replaceChild(frag, node);

            if (!firstHighlight) firstHighlight = mark;
        }

        // 3) 첫 번째 하이라이트로 스크롤
        if (firstHighlight) {
            setTimeout(() => {
                firstHighlight.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 800);
        }

        // 4) URL에서 highlight 파라미터 제거 (뒤로가기 시 깔끔하게)
        if (window.history.replaceState) {
            const cleanUrl = window.location.pathname;
            window.history.replaceState({}, '', cleanUrl);
        }
    })();
    
