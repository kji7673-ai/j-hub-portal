#!/bin/bash
if [ -d "/mnt/gcs_db" ]; then
    echo "GCS FUSE mount detected. Setting up persistent directories..."
    mkdir -p /mnt/gcs_db/reports/weekly/uploads
    mkdir -p /mnt/gcs_db/data
    cp -rn /app/reports/* /mnt/gcs_db/reports/ 2>/dev/null || true
    cp -rn /app/src/data/* /mnt/gcs_db/data/ 2>/dev/null || true
    cp -n /app/edu_data.db /mnt/gcs_db/data/ 2>/dev/null || true
    
    # Force remove
    rm -rf /app/reports
    rm -rf /app/src/data
    rm -rf /app/reports  # Just to be sure
    
    # Symlink
    ln -sf /mnt/gcs_db/reports /app/reports
    ln -sf /mnt/gcs_db/data /app/src/data
    
    echo "Symlinks created:"
    ls -l /app | grep reports
fi
exec gunicorn --bind :$PORT --workers 1 --threads 8 --timeout 0 app:app
