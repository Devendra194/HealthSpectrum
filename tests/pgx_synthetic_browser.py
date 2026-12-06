"""Frontend-only PGx sample regression; run body inside browser_automation's async page context.

Real-patient toggle deliberately excluded: its GET auto-syncs clinical records
(backend/routers/alerts.py:259), violating read-only test-data safety.
No auth/API mocks, interceptions, or real clinical mutations.
"""
import json


async def run_pgx_sample_checks(page, base_url, email, password):
    results = []
    requests_seen = []
    feature_errors = []
    page.on("pageerror", lambda error: feature_errors.append(str(error)))
    await page.set_viewport_size({"width": 1920, "height": 1080})
    await page.goto(base_url + '/login?role=doctor')
    await page.get_by_test_id('login-email-input').fill(email)
    await page.get_by_test_id('login-password-input').fill(password)
    await page.get_by_test_id('login-submit-button').click(force=True)
    await page.wait_for_url('**/doctor/dashboard', timeout=20000)
    page.on('request', lambda req: requests_seen.append({'method': req.method, 'url': req.url, 'body': req.post_data}))
    await page.goto(base_url + '/doctor/pgx-risk-queue')
    await page.get_by_test_id('pgx-table').wait_for(timeout=20000)
    await page.wait_for_timeout(500)
    rows = page.locator('[data-testid^="pgx-row-"]')

    async def check(name, action):
        try:
            await action()
            results.append({'name': name, 'passed': True})
            print('PASS ' + name)
        except Exception as error:
            results.append({'name': name, 'passed': False, 'error': str(error)})
            print('FAIL ' + name + ': ' + str(error))

    async def defaults():
        assert await rows.count() == 8
        assert await page.get_by_test_id('pgx-mode-synthetic').get_attribute('aria-pressed') == 'true'
        assert 'not real patients' in await page.get_by_test_id('pgx-synthetic-notice').inner_text()
        assert '4 critical' in await page.get_by_test_id('pgx-critical-count').inner_text()
        for i, rule in enumerate([1, 4, 6, 61, 25, 67, 5, 20], 1):
            sid = f'sample-pgx-{i:02d}'
            assert await page.get_by_test_id('pgx-health-id-' + sid).inner_text() == f'SYNTHETIC-{i:02d}'
            assert f'rule #{rule} · CPIC/PharmGKB matrix' in await page.get_by_test_id('pgx-source-' + sid).inner_text()
        assert await page.locator('[data-testid^="pgx-patient-link-"]').count() == 0
        assert await page.get_by_test_id('pgx-table').locator('a').count() == 0
    await check('default labels, rules, 8 rows, 4 critical and no sample profile links', defaults)

    async def searches():
        for query, expected in [('sAmPlE pAtIeNt 01', 1), ('cYp2c19', 2), ('cLoPiDoGrEl', 1), ('sYnThEtIc-08', 1), ('TEST_UNKNOWN_PGX', 0)]:
            await page.get_by_test_id('pgx-search').fill(query)
            assert await rows.count() == expected, query
            if expected == 0:
                assert await page.get_by_test_id('pgx-empty').is_visible()
        await page.get_by_test_id('pgx-search').fill('')
    await check('case-insensitive patient, gene, medication, health-ID and empty search', searches)

    async def severities():
        await page.get_by_test_id('pgx-search').fill('')
        for severity, expected in [('critical', 4), ('warning', 3), ('info', 1)]:
            await page.get_by_test_id('pgx-sev-' + severity).click(force=True)
            assert await rows.count() == expected
        await page.get_by_test_id('pgx-sev-warning').click(force=True)
        await page.get_by_test_id('pgx-search').fill('cYp2c19')
        await page.get_by_test_id('pgx-status-filter').select_option('active')
        assert await rows.count() == 1
        assert await page.get_by_test_id('pgx-sample-patient-sample-pgx-05').is_visible()
        await page.get_by_test_id('pgx-status-filter').select_option('reviewed')
        assert await rows.count() == 0
        await page.get_by_test_id('pgx-sync-btn').click(force=True)
    await check('severity 4/3/1 and combined search/status/severity filters', severities)

    async def cancel_review():
        await page.get_by_test_id('pgx-review-btn-0').click(force=True)
        await page.get_by_test_id('pgx-review-notes').fill('TEST_cancelled note')
        await page.get_by_test_id('pgx-cancel-review').click(force=True)
        assert await page.get_by_test_id('review-inline-form').count() == 0
        assert await page.get_by_test_id('pgx-status-sample-pgx-01').inner_text() == 'Active'
        assert await page.locator('[data-testid^="pgx-saved-note-"]').count() == 0
        await page.get_by_test_id('pgx-review-btn-0').click(force=True)
        assert await page.get_by_test_id('pgx-review-notes').input_value() == ''
        await page.get_by_test_id('pgx-cancel-review').click(force=True)
    await check('cancel changes nothing and clears draft', cancel_review)

    async def review():
        await page.get_by_test_id('pgx-review-btn-0').click(force=True)
        await page.get_by_test_id('pgx-review-notes').fill('  TEST_review sample 01  ')
        await page.get_by_test_id('pgx-submit-review').click(force=True)
        assert await page.get_by_test_id('pgx-status-sample-pgx-01').inner_text() == 'Reviewed'
        assert await page.get_by_test_id('pgx-saved-note-sample-pgx-01').inner_text() == 'TEST_review sample 01'
        assert '3 critical' in await page.get_by_test_id('pgx-critical-count').inner_text()
        assert await rows.count() == 8
        await page.get_by_test_id('pgx-status-filter').select_option('active')
        assert await rows.count() == 7
        await page.get_by_test_id('pgx-status-filter').select_option('reviewed')
        assert await rows.count() == 1
        assert await page.get_by_test_id('pgx-sample-patient-sample-pgx-01').is_visible()
        await page.get_by_test_id('pgx-status-filter').select_option('open')
    await check('review sample01 persists note, reduces active count and filters correctly', review)

    async def dismiss():
        await page.get_by_test_id('pgx-dismiss-btn-1').click(force=True)
        await page.get_by_test_id('pgx-review-notes').fill('TEST_dismiss sample 02')
        await page.get_by_test_id('pgx-submit-review').click(force=True)
        assert await rows.count() == 7
        assert await page.get_by_test_id('pgx-sample-patient-sample-pgx-02').count() == 0
        await page.get_by_test_id('pgx-status-filter').select_option('dismissed')
        assert await rows.count() == 1
        assert await page.get_by_test_id('pgx-status-sample-pgx-02').inner_text() == 'Dismissed'
        assert await page.get_by_test_id('pgx-saved-note-sample-pgx-02').inner_text() == 'TEST_dismiss sample 02'
    await check('dismiss sample02 hides default row and exposes saved dismissal note', dismiss)

    async def reset():
        await page.get_by_test_id('pgx-search').fill('SYNTHETIC-02')
        await page.get_by_test_id('pgx-sev-critical').click(force=True)
        for _ in range(3):
            await page.get_by_test_id('pgx-sync-btn').click(force=True)
            assert await rows.count() == 8
            assert await page.get_by_test_id('pgx-search').input_value() == ''
            assert await page.get_by_test_id('pgx-status-filter').input_value() == 'open'
            assert await page.get_by_test_id('pgx-sev-all').get_attribute('aria-pressed') == 'true'
            assert await page.locator('[data-testid^="pgx-saved-note-"]').count() == 0
            assert await page.locator('[data-testid^="pgx-status-sample-pgx-"]').filter(has_text='Active').count() == 8
        await page.get_by_test_id('pgx-review-btn-0').click(force=True)
        await page.get_by_test_id('pgx-review-notes').fill('TEST_pending reset')
        await page.get_by_test_id('pgx-sync-btn').click(force=True)
        assert await page.get_by_test_id('review-inline-form').count() == 0
    await check('repeated resets clear notes, filters and pending review without duplicates', reset)

    async def reload():
        await page.get_by_test_id('pgx-dismiss-btn-0').click(force=True)
        await page.get_by_test_id('pgx-review-notes').fill('TEST_not persisted')
        await page.get_by_test_id('pgx-submit-review').click(force=True)
        assert await rows.count() == 7
        await page.reload()
        await page.get_by_test_id('pgx-table').wait_for(timeout=20000)
        assert await rows.count() == 8
        assert await page.locator('[data-testid^="pgx-saved-note-"]').count() == 0
        assert await page.get_by_test_id('pgx-status-sample-pgx-01').inner_text() == 'Active'
    await check('reload restores pristine samples using real session refresh', reload)

    async def responsive():
        for width in [320, 768, 1024, 1440]:
            await page.set_viewport_size({'width': width, 'height': 1080})
            await page.wait_for_timeout(300)
            dimensions = await page.evaluate('''() => ({viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth})''')
            assert dimensions['document'] <= width and dimensions['body'] <= width, str(dimensions)
            for testid in ['pgx-queue-title', 'pgx-sync-btn', 'pgx-mode-synthetic', 'pgx-mode-real', 'pgx-search', 'pgx-status-filter']:
                box = await page.get_by_test_id(testid).bounding_box()
                assert box and box['x'] >= 0 and box['x'] + box['width'] <= width + 1, (width, testid, box)
            control_ids = ['pgx-sync-btn', 'pgx-mode-synthetic', 'pgx-mode-real', 'pgx-search', 'pgx-status-filter', 'pgx-sev-all', 'pgx-sev-critical', 'pgx-sev-warning', 'pgx-sev-info']
            boxes = [(testid, await page.get_by_test_id(testid).bounding_box()) for testid in control_ids]
            for i, (aid, a) in enumerate(boxes):
                for bid, b in boxes[i + 1:]:
                    overlap = min(a['x'] + a['width'], b['x'] + b['width']) - max(a['x'], b['x']) > 1 and min(a['y'] + a['height'], b['y'] + b['height']) - max(a['y'], b['y']) > 1
                    assert not overlap, (width, aid, bid)
            await page.get_by_test_id('pgx-review-btn-0').click(force=True)
            await page.get_by_test_id('pgx-review-notes').fill('TEST_mobile draft')
            await page.get_by_test_id('pgx-cancel-review').click(force=True)
            print('PASS responsive controls and no page overflow at ' + str(width))
        await page.set_viewport_size({'width': 1920, 'height': 1080})
        await page.wait_for_timeout(300)
    await check('responsive 320/768/1024/1440 no overflow, overlapping controls, or input blockage', responsive)

    async def ids():
        duplicate_ids = await page.get_by_test_id('pgx-queue-title').locator('xpath=../../..').evaluate('''root => { const ids = Array.from(root.querySelectorAll('[data-testid]')).map(e => e.dataset.testid); return ids.filter((id, i) => ids.indexOf(id) !== i); }''')
        assert not duplicate_ids, duplicate_ids
    await check('changed queue has no duplicate testids', ids)

    async def network():
        await page.wait_for_timeout(1000)
        forbidden = [r for r in requests_seen if '/api/alerts' in r['url'] or (r['method'] not in ['GET', 'HEAD', 'OPTIONS'] and '/api/' in r['url'] and '/api/auth/' not in r['url']) or any(token in r['url'] + (r['body'] or '') for token in ['sample-pgx-', 'sample-patient-', 'SYNTHETIC-'])]
        assert not forbidden, forbidden
        print('SAMPLE API NETWORK ' + json.dumps([r for r in requests_seen if '/api/' in r['url']]))
        assert not feature_errors, feature_errors
    await check('network isolation: zero alert APIs, clinical writes, sample IDs submitted or page errors', network)

    error_text = await page.evaluate('''() => {
    const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
    return errorElements.map(el => el.textContent).join(", ");
    }''')
    print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
    await page.screenshot(path='pgx_verified.jpeg', quality=40, full_page=False)
    print('RESULTS ' + json.dumps(results))
    from pathlib import Path
    Path('/app/test_reports/pgx_synthetic_results.json').write_text(json.dumps({'results': results, 'network_requests': requests_seen, 'page_errors': feature_errors}, indent=2))