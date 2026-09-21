import os
import subprocess
import datetime
import time

def run_healer():
    base_dir = os.path.dirname(os.path.abspath(__file__))
    auto_healer_path = os.path.join(base_dir, 'auto_healer.py')

    if os.path.exists(auto_healer_path):
        print(f"[{datetime.datetime.now()}] Orchestrator: Starting auto_healer.py...")
        result = subprocess.run(['python3', auto_healer_path], capture_output=True, text=True)
        print(result.stdout)
        if result.stderr:
            print(f"Errors:\n{result.stderr}")
    else:
        print(f"[{datetime.datetime.now()}] Orchestrator: auto_healer.py not found.")

def run_gsheets_sync():
    base_dir = os.path.dirname(os.path.abspath(__file__))
    sync_script_path = os.path.join(base_dir, 'scripts', 'sync_gsheets.py')

    if os.path.exists(sync_script_path):
        print(f"[{datetime.datetime.now()}] Orchestrator: Starting sync_gsheets.py...")
        result = subprocess.run(['python3', sync_script_path], capture_output=True, text=True)
        print(result.stdout)
        if result.stderr:
            print(f"Errors:\n{result.stderr}")
    else:
        print(f"[{datetime.datetime.now()}] Orchestrator: sync_gsheets.py not found.")

def run_workspace_bot():
    base_dir = os.path.dirname(os.path.abspath(__file__))
    bot_path = os.path.join(base_dir, "scripts", "update_workspace_bot.py")

    if os.path.exists(bot_path):
        print(f"[{datetime.datetime.now()}] Orchestrator: Starting update_workspace_bot.py...")
        result = subprocess.run(["python3", bot_path], capture_output=True, text=True)
        print(result.stdout)
        if result.stderr:
            print(f"Errors:\n{result.stderr}")
    else:
        print(f"[{datetime.datetime.now()}] Orchestrator: update_workspace_bot.py not found.")

def main():
    print(f"[{datetime.datetime.now()}] Starting J-HUB Pipeline Orchestrator...")
    run_healer()
    run_gsheets_sync()
    run_workspace_bot()
    print(f"[{datetime.datetime.now()}] Pipeline Orchestrator finished.")

if __name__ == '__main__':
    main()
