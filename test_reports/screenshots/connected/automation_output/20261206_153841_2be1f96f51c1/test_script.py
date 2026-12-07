async def run_test(page, output_dir, page_url):
    from pathlib import Path
    try:
        print('FILE EXISTS', Path('/app/tests/connected_samples_browser.py').exists())
        exec(Path('/app/tests/connected_samples_browser.py').read_text())
        await run_connected_checks(page, 'https://shift-to-emergents--7sbrpts0.preview.emergentagent.com', 'drjohn@qhstest.com', 'Doctor@123!')
    except Exception as e:
        print('HARNESS FAILURE', repr(e))
