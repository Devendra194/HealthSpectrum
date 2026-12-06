async def run_test(page, output_dir, page_url):
    from pathlib import Path
    try:
        scope = {}
        exec(Path('/app/tests/connected_samples_browser.py').read_text(), scope)
        await scope['run_connected_checks'](page, 'https://qhs-medschedule--0cav30qw.preview.emergentagent.com', 'drjohn@qhstest.com', 'Doctor@123!')
    except Exception as e:
        print('HARNESS FAILURE', repr(e))
