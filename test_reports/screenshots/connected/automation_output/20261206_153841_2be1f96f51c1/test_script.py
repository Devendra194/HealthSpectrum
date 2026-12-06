async def run_test(page, output_dir, page_url):
    from pathlib import Path
    try:
        print('FILE EXISTS', Path('/app/tests/connected_samples_browser.py').exists())
        exec(Path('/app/tests/connected_samples_browser.py').read_text())
        await run_connected_checks(page, 'https://bdb25c83-6fb1-46ad-aa70-52a42a18db0d.preview.emergentagent.com', 'drjohn@qhstest.com', 'Doctor@123!')
    except Exception as e:
        print('HARNESS FAILURE', repr(e))
