let searchTimeout;
function filterOcrCards() {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
        const input = document.getElementById('ocr-search-input').value.toLowerCase().replace(/\s+/g, '');
        const sections = document.querySelectorAll('.ocr-dept-section');
        
        sections.forEach(section => {
            const cards = section.querySelectorAll('.ocr-card');
            let visibleCount = 0;
            
            cards.forEach(card => {
                const title = card.querySelector('.ocr-card-title').textContent.toLowerCase().replace(/\s+/g, '');
                const content = card.querySelector('.ocr-card-content').textContent.toLowerCase().replace(/\s+/g, '');
                
                if (title.includes(input) || content.includes(input)) {
                    card.style.display = 'flex';
                    visibleCount++;
                } else {
                    card.style.display = 'none';
                }
            });
            
            // 검색 결과가 없는 본부 섹션 전체 숨김 처리
            if (visibleCount === 0 && input !== '') {
                section.style.display = 'none';
            } else {
                section.style.display = 'block';
            }
        });
    }, 250); // 250ms Debouncing
}
