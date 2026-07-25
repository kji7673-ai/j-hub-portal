with open("/Users/joongilkim/Desktop/03_업무자료/법규관련/j-hub-portal/scripts/inject_approved_text.py", "r", encoding="utf-8") as f:
    text = f.read()

# 1. Add scroll-margin-top to ocr-dept-section
text = text.replace(
    '<div id="dept-{idx}" class="ocr-dept-section" style="width: 100%; margin-top: 10px; margin-bottom: 10px;">',
    '<div id="dept-{idx}" class="ocr-dept-section" style="width: 100%; margin-top: 10px; margin-bottom: 10px; scroll-margin-top: 80px;">'
)

# 2. Add debouncing and space-ignoring search logic to the JS
old_js = """<script>
function filterOcrCards() {
    const input = document.getElementById('ocr-search-input').value.toLowerCase();
    const sections = document.querySelectorAll('.ocr-dept-section');
    
    sections.forEach(section => {
        const cards = section.querySelectorAll('.ocr-card');
        let visibleCount = 0;
        
        cards.forEach(card => {
            const title = card.querySelector('.ocr-card-title').textContent.toLowerCase();
            const content = card.querySelector('.ocr-card-content').textContent.toLowerCase();
            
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
}
</script>"""

new_js = """<script>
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
</script>"""

text = text.replace(old_js, new_js)

with open("/Users/joongilkim/Desktop/03_업무자료/법규관련/j-hub-portal/scripts/inject_approved_text.py", "w", encoding="utf-8") as f:
    f.write(text)

print("Applied fixes to j-journal script!")
