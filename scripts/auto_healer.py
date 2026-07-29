#!/usr/bin/env python3
import sys
import subprocess
import re
import os

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def run_tests():
    print("[Auto-Healer] Running tests to detect issues...")
    try:
        result = subprocess.run(
            [sys.executable, "-m", "pytest", "tests/"],
            cwd=PROJECT_ROOT,
            capture_output=True,
            text=True
        )
        if result.returncode == 0:
            print("[Auto-Healer] All tests passed! No healing required.")
            return True, ""
        return False, result.stdout
    except Exception as e:
        print(f"[Auto-Healer] Failed to run tests: {e}")
        return False, str(e)

def apply_deterministic_fixes(test_output):
    print("[Auto-Healer] Analyzing test failures for known patterns...")
    fixes_applied = 0
    modules_to_check = ['json', 'os', 're']
    target_files = [os.path.join(PROJECT_ROOT, 'app.py')]
    if os.path.exists(os.path.join(PROJECT_ROOT, 'routes', 'api_journal.py')):
        target_files.append(os.path.join(PROJECT_ROOT, 'routes', 'api_journal.py'))
        
    for target_file in target_files:
        if not os.path.exists(target_file):
            continue
            
        with open(target_file, 'r', encoding='utf-8') as f:
            content = f.read()
            
        modified = False
        for mod in modules_to_check:
            if re.search(rf"{mod}\.", content) and not re.search(rf"^import\s+{mod}", content, re.MULTILINE):
                print(f"[Auto-Healer] Injecting missing import '{mod}' into {os.path.basename(target_file)}")
                content = f"import {mod}\n" + content
                modified = True
                fixes_applied += 1
                
        if modified:
            with open(target_file, 'w', encoding='utf-8') as f:
                f.write(content)
                
    return fixes_applied > 0

def format_code():
    print("[Auto-Healer] Ensuring code formatting...")
    try:
        count = 0
        for root, dirs, files in os.walk(PROJECT_ROOT):
            if '.venv' in root or '.git' in root or 'node_modules' in root: continue
            for file in files:
                if file.endswith('.py'):
                    path = os.path.join(root, file)
                    with open(path, 'r', encoding='utf-8') as f:
                        lines = f.readlines()
                    new_lines = [line.rstrip() + '\n' for line in lines]
                    if lines != new_lines:
                        with open(path, 'w', encoding='utf-8') as f:
                            f.writelines(new_lines)
                        count += 1
        if count > 0:
            print(f"[Auto-Healer] Cleaned up trailing whitespace in {count} files.")
    except Exception as e:
        print(f"[Auto-Healer] Formatting failed: {e}")

def main():
    print("==========================================")
    print("🤖 Auto-Healer Pipeline Triggered")
    
    format_code()
    
    passed, output = run_tests()
    if passed:
        sys.exit(0)
        
    print("[Auto-Healer] Tests failed! Attempting deterministic auto-fixes...")
    fixed = apply_deterministic_fixes(output)
    
    if fixed:
        print("[Auto-Healer] Fixes applied. Re-running tests...")
        passed_again, output_again = run_tests()
        if passed_again:
            print("✅ Auto-Healer successfully recovered the code state!")
            sys.exit(0)
        else:
            print("❌ Auto-Healer applied fixes, but tests still fail.")
            print(output_again)
            sys.exit(1)
    else:
        print("❌ Auto-Healer could not identify any deterministic fixes for the failures.")
        print(output)
        sys.exit(1)

if __name__ == '__main__':
    main()
