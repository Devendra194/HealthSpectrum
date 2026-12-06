"""Connected UI-only samples. Run run_connected_checks inside browser automation async context.
Unsafe real-alert GETs are ABORTED, never fulfilled with fake success data.
"""
import json

async def run_connected_checks(page, base_url, email, password):
    results, network, blocked, errors = [], [], [], []
    phase = {'value': 'synthetic'}
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: network.append({'phase': phase['value'], 'method': r.method, 'url': r.url, 'body': r.post_data}))
    async def guard(route):
        r = route.request
        if '/api/alerts' in r.url or (r.method not in ['GET', 'HEAD', 'OPTIONS'] and '/api/auth/' not in r.url and '/api/' in r.url):
            blocked.append({'phase': phase['value'], 'method': r.method, 'url': r.url})
            await route.abort()
        else:
            await route.continue_()
    await page.route('**/api/**', guard)
    await page.set_viewport_size({'width': 1920, 'height': 1080})
    t = page.get_by_test_id
    async def click(id):
        await t(id).click(force=True)
        await page.wait_for_timeout(100)
    async def nav(which):
        await page.evaluate('window.scrollTo(0,0)')
        await page.wait_for_timeout(300)
        if await t('mobile-nav-button').is_visible() and not await t('nav-' + which).filter(visible=True).count():
            await click('mobile-nav-button')
            await page.wait_for_timeout(400)
        await t('nav-' + which).filter(visible=True).click(force=True)
        await page.wait_for_timeout(400)
    async def check(name, fn):
        try:
            await fn()
            results.append({'name': name, 'passed': True})
            print('PASS ' + name)
        except Exception as e:
            results.append({'name': name, 'passed': False, 'error': str(e)})
            print('FAIL ' + name + ': ' + str(e))
            await page.set_viewport_size({'width':1920,'height':1080})
    async def rx_filter(status):
        await click('rx-status-filter')
        await page.wait_for_timeout(200)
        await click('rx-filter-' + status)
    async def rx_count(n):
        assert await page.locator('[data-testid^="rx-row-"]').count() == n
    async def alert_count(n):
        assert await page.locator('[data-testid^="alert-card-"]').count() == n
    async def pgx_count(n):
        assert await page.locator('[data-testid^="pgx-row-"]').count() == n
    async def add_rx(patient='01', medication='Clopidogrel'):
        await click('new-rx-btn')
        await click('rx-patient-select')
        await page.wait_for_timeout(200)
        await click('rx-patient-option-sample-patient-' + patient)
        await t('rx-input-medication-name').fill(medication)
        await t('rx-input-notes').fill('TEST_sample note')
        await t('rx-input-instructions').fill('TEST_sample instructions')
        await click('rx-save-btn')
        assert await t('new-rx-modal').count() == 0
    async def status_rx(rx_id, action):
        row = page.locator('[data-testid^="rx-row-"]').filter(has=t('rx-number-' + rx_id))
        await row.locator('[data-testid^="rx-' + action + '-"]').click(force=True)
        await page.wait_for_timeout(100)
    async def unique():
        duplicates = await page.locator('main').evaluate('''root => { const ids = Array.from(root.querySelectorAll('[data-testid]')).map(e => e.dataset.testid); return ids.filter((id,i) => ids.indexOf(id)!==i); }''')
        assert not duplicates, duplicates
    async def login():
        await click('login-role-doctor')
        await t('login-email-input').fill(email)
        await t('login-password-input').fill(password)
        await click('login-submit-button')
        await page.wait_for_url('**/doctor/dashboard', timeout=20000)
    await page.goto(base_url + '/login?role=doctor')
    await login()
    await nav('prescriptions')
    await t('rx-table').wait_for(timeout=15000)
    await page.screenshot(path='connected_initial.jpeg', quality=40, full_page=False)
    async def defaults_rx():
        for status, count in [('active',10),('all',12),('completed',1),('cancelled',1)]:
            await rx_filter(status)
            await rx_count(count)
        await rx_filter('active')
        for query, count in [('sAmPlE pAtIeNt 01',2),('cLoPiDoGrEl',1),('sAmPlE-rX-0001',1),('TEST_UNKNOWN',0)]:
            await t('rx-search').fill(query)
            await rx_count(count)
        assert await t('rx-empty').is_visible()
        await t('rx-search').fill('')
        assert await page.locator('[data-testid^="rx-patient-link-"]').count() == 0
        await unique()
    await check('Rx default 10/12/1/1, case-insensitive searches, empty state, safe patient labels and unique testids', defaults_rx)
    async def defaults_alerts():
        await nav('clinical-alerts')
        await alert_count(10)
        assert '5 critical' in await t('alerts-critical-count').inner_text()
        assert '4 warning' in await t('alerts-warning-count').inner_text()
        for sev, count in [('critical',5),('warning',4),('info',1)]:
            await click('sev-filter-' + sev)
            await alert_count(count)
        await click('sev-filter-all')
        await click('type-filter-allergy'); await alert_count(2)
        await click('type-filter-pgx'); await alert_count(8)
        await click('type-filter-pgx')
        for query, count in [('sAmPlE pAtIeNt 01',2),('cYp2c19',2),('aMoXiCiLlIn',1),('sYnThEtIc-08',1),('TEST_UNKNOWN',0)]:
            await t('alerts-search').fill(query); await alert_count(count)
        assert await t('alerts-empty').is_visible()
        await t('alerts-search').fill('')
        assert await page.locator('[data-testid^="alert-patient-link-"]').count() == 0
        await unique()
        await nav('pgx-risk-queue'); await pgx_count(8)
        for query, count in [('sAmPlE pAtIeNt 01',1),('cYp2c19',2),('cLoPiDoGrEl',1),('sYnThEtIc-08',1),('TEST_UNKNOWN',0)]:
            await t('pgx-search').fill(query); await pgx_count(count)
        await t('pgx-search').fill('')
        assert await page.locator('[data-testid^="pgx-patient-link-"]').count() == 0
        await unique()
    await check('Alerts 10, allergy2/PGx8, severity5/4/1; PGx8; searches and safe profile labels', defaults_alerts)
    async def modal_validation():
        await nav('prescriptions'); await click('new-rx-btn')
        await click('rx-save-btn')
        assert 'Select a patient' in await t('rx-form-error').inner_text()
        await click('rx-patient-select'); await page.wait_for_timeout(200)
        assert await page.locator('[data-testid^="rx-patient-option-"]').count() == 8
        await click('rx-patient-option-sample-patient-01')
        await click('rx-save-btn')
        assert await t('rx-form-error').is_visible()
        await t('rx-input-medication-name').fill('TEST_unknown')
        await t('rx-input-start-date').fill('2026-02-24')
        await t('rx-input-end-date').fill('2026-02-23')
        await click('rx-save-btn')
        assert 'End date' in await t('rx-form-error').inner_text()
        await t('rx-input-end-date').fill('2026-02-25')
        for value in ['-1','13','1.5']:
            await t('rx-input-refills-allowed').fill(value)
            assert not await t('rx-input-refills-allowed').evaluate('(e) => e.checkValidity()')
            await click('rx-save-btn')
            assert await t('new-rx-modal').is_visible()
        await t('rx-input-refills-allowed').fill('12')
        assert await t('rx-input-refills-allowed').evaluate('(e) => e.checkValidity()')
        await unique()
        await click('rx-modal-cancel'); await rx_count(10)
        await click('new-rx-btn')
        assert await t('rx-input-medication-name').input_value() == ''
        await click('rx-modal-close'); await rx_count(10)
    await check('Sample modal eight patients, required/date/refill validation, cancel/close and cleared draft', modal_validation)
    async def cross_reviews():
        await nav('clinical-alerts')
        await click('alert-review-toggle-sample-pgx-01')
        await t('alert-notes-input-sample-pgx-01').fill('TEST_cancelled')
        await click('alert-review-toggle-sample-pgx-01')
        await click('alert-review-toggle-sample-pgx-01')
        assert await t('alert-notes-input-sample-pgx-01').input_value() == ''
        await t('alert-notes-input-sample-pgx-01').fill('  TEST_cross_review  ')
        await click('alert-confirm-review-sample-pgx-01')
        await nav('pgx-risk-queue')
        assert (await t('pgx-status-sample-pgx-01').inner_text()).lower() == 'reviewed'
        assert await t('pgx-saved-note-sample-pgx-01').inner_text() == 'TEST_cross_review'
        await click('pgx-dismiss-btn-1')
        await t('pgx-review-notes').fill('TEST_cancelled'); await click('pgx-cancel-review')
        await click('pgx-dismiss-btn-1')
        assert await t('pgx-review-notes').input_value() == ''
        await t('pgx-review-notes').fill('TEST_cross_dismiss'); await click('pgx-submit-review')
        await nav('clinical-alerts')
        await t('alerts-status-filter').select_option('dismissed')
        await alert_count(1)
        assert 'TEST_cross_dismiss' in await t('alert-saved-note-sample-pgx-02').inner_text()
        await t('alerts-status-filter').select_option('reviewed'); await alert_count(1)
        assert 'TEST_cross_review' in await t('alert-saved-note-sample-pgx-01').inner_text()
    await check('Bidirectional review/dismiss/note sync with SPA persistence and cancel clearing drafts', cross_reviews)
    async def duplicate_resolution():
        await nav('prescriptions')
        await add_rx(medication='  cLoPiDoGrEl  ')
        await rx_count(11)
        await status_rx('sample-rx-1','complete'); await rx_count(10)
        await nav('clinical-alerts'); await alert_count(9)
        assert (await t('alert-status-sample-pgx-01').inner_text()).lower() == 'reviewed'
        await nav('pgx-risk-queue'); await pgx_count(7)
        assert await t('pgx-saved-note-sample-pgx-01').inner_text() == 'TEST_cross_review'
        await nav('prescriptions'); await status_rx('sample-rx-13','cancel')
        await nav('clinical-alerts'); await t('alerts-status-filter').select_option('resolved'); await alert_count(1)
        assert await t('alert-resolved-sample-pgx-01').is_visible()
        await nav('pgx-risk-queue'); await t('pgx-status-filter').select_option('resolved'); await pgx_count(1)
        assert await t('pgx-resolved-sample-pgx-01').is_visible()
        await nav('prescriptions'); await add_rx(medication='CLOPIDOGREL')
        await nav('clinical-alerts'); await alert_count(9)
        assert (await t('alert-status-sample-pgx-01').inner_text()).lower() == 'active'
        assert await t('alert-saved-note-sample-pgx-01').count() == 0
        await nav('pgx-risk-queue'); await pgx_count(7)
        assert (await t('pgx-status-sample-pgx-01').inner_text()).lower() == 'active'
        assert await t('pgx-saved-note-sample-pgx-01').count() == 0
    await check('Duplicate active Rx preserves review; last completion resolves both pages; exact re-add reopens once', duplicate_resolution)
    async def unassessed_allergy():
        await nav('prescriptions')
        await add_rx(medication='TEST_unknown')
        assert await t('rx-unscreened-sample-rx-15').is_visible()
        await add_rx(patient='02',medication='Clopidogrel')
        assert await t('rx-unscreened-sample-rx-16').is_visible()
        await status_rx('sample-rx-9','cancel')
        await nav('clinical-alerts'); await alert_count(8)
        await t('alerts-status-filter').select_option('resolved'); await alert_count(1)
        assert await t('alert-resolved-sample-allergy-1').is_visible()
        await t('alerts-status-filter').select_option('open')
        assert (await t('alert-status-sample-allergy-2').inner_text()).lower() == 'active'
        await nav('pgx-risk-queue'); await pgx_count(7)
    await check('Unknown/wrong pair unassessed without false alerts; allergy cancellation only resolves exact allergy', unassessed_allergy)
    async def reset_all():
        for page_name, reset_id in [('pgx-risk-queue','pgx-sync-btn'),('clinical-alerts','sync-alerts-btn'),('prescriptions','rx-reset-examples')]:
            await nav(page_name)
            await click(reset_id); await click(reset_id)
            await nav('prescriptions'); await rx_count(10); await rx_filter('all'); await rx_count(12)
            await nav('clinical-alerts'); await alert_count(10)
            assert await page.locator('[data-testid^="alert-saved-note-"]').count() == 0
            await nav('pgx-risk-queue'); await pgx_count(8)
            assert await page.locator('[data-testid^="pgx-saved-note-"]').count() == 0
        await click('pgx-review-btn-0'); await t('pgx-review-notes').fill('TEST_pending')
        await click('pgx-sync-btn'); assert await t('review-inline-form').count() == 0
        await nav('clinical-alerts'); await click('alert-review-toggle-sample-pgx-01')
        await t('alert-notes-input-sample-pgx-01').fill('TEST_pending')
        await click('sync-alerts-btn'); assert await t('alert-review-panel-sample-pgx-01').count() == 0
    await check('Repeated resets from every page restore 12/10/8 and clear saved notes and pending review drafts', reset_all)
    async def source_safety():
        await nav('prescriptions'); await add_rx(medication='TEST_preserved')
        phase['value'] = 'real-source-readonly'
        await click('rx-mode-real')
        await page.wait_for_timeout(800)
        assert await t('rx-mode-real').get_attribute('aria-pressed') == 'true'
        assert await page.locator('[data-testid^="rx-sample-patient-"]').count() == 0
        assert await t('new-rx-modal').count() == 0
        await nav('clinical-alerts')
        assert await t('alerts-mode-real').get_attribute('aria-pressed') == 'true'
        await t('alerts-error').wait_for(timeout=15000)
        await nav('pgx-risk-queue')
        assert await t('pgx-mode-real').get_attribute('aria-pressed') == 'true'
        await t('pgx-error').wait_for(timeout=15000)
        assert blocked and all(b['phase'] == 'real-source-readonly' for b in blocked)
        await click('pgx-mode-synthetic'); phase['value'] = 'synthetic'
        await pgx_count(8)
        await nav('prescriptions'); await rx_count(11)
        assert await t('rx-unscreened-sample-rx-13').is_visible()
        await click('rx-reset-examples')
    await check('Shared real source selection: safe Rx read, ABORTED alert GET errors, sample state preserved on return', source_safety)
    async def responsive():
        for width in [320,768,1024,1440]:
            await page.set_viewport_size({'width':width,'height':844})
            for name, prefix in [('prescriptions','rx'),('clinical-alerts','alerts'),('pgx-risk-queue','pgx')]:
                await nav(name)
                dims = await page.evaluate('() => ({width:innerWidth, doc:document.documentElement.scrollWidth,body:document.body.scrollWidth})')
                assert dims['doc'] <= width and dims['body'] <= width, (name,width,dims)
                await unique()
                for id in [prefix+'-search', prefix+'-mode-synthetic', prefix+'-mode-real',prefix+'-status-filter']:
                    box = await t(id).bounding_box()
                    assert box and box['x'] >= 0 and box['x']+box['width'] <= width+1, (name,width,id,box)
            await nav('prescriptions'); await click('new-rx-btn')
            box = await t('new-rx-modal').bounding_box()
            assert box['x'] >= 0 and box['x']+box['width'] <= width+1 and box['y'] >= 0 and box['y']+box['height'] <= 845, (width,box)
            await t('rx-input-medication-name').fill('TEST_responsive')
            await t('rx-save-btn').scroll_into_view_if_needed()
            assert await t('rx-save-btn').is_visible()
            await click('rx-modal-cancel')
            print('PASS responsive ' + str(width))
        await page.set_viewport_size({'width':1920,'height':1080})
    await check('Responsive 320/768/1024/1440: all pages, modal bounds/scrolling, input usable and unique testids', responsive)
    async def reload_logout():
        await nav('prescriptions'); await add_rx(medication='TEST_reload')
        await rx_count(11)
        await page.reload(); await t('rx-table').wait_for(timeout=20000); await rx_count(10)
        await add_rx(medication='TEST_logout'); await rx_count(11)
        await click('profile-menu-button'); await click('logout-button')
        await page.wait_for_url('**/login',timeout=20000)
        await login(); await nav('prescriptions'); await rx_count(10)
        await nav('clinical-alerts'); await alert_count(10)
        await nav('pgx-risk-queue'); await pgx_count(8)
    await check('Reload and actual logout/login reset workspace sample state to 10/10/8 visible defaults', reload_logout)
    async def isolation():
        sample_requests = [r for r in network if r['phase'] == 'synthetic' and any(p in r['url'] for p in ['/api/prescriptions','/api/clinical/patients','/api/alerts'])]
        ids_sent = [r for r in network if '/api/' in r['url'] and any(p in r['url']+(r['body'] or '') for p in ['sample-patient-','sample-pgx-','sample-rx-','SYNTHETIC-'])]
        assert not sample_requests, sample_requests
        assert not ids_sent, ids_sent
        assert not errors, errors
        print('NETWORK ISOLATION PASS: no synthetic clinical requests, no submitted sample IDs, no page errors')
    await check('Network isolation and zero runtime page errors', isolation)
    error_text = await page.evaluate('''() => {
      const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
      return errorElements.map(el => el.textContent).join(', ');
    }''')
    print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
    await page.screenshot(path='connected_final.jpeg',quality=40,full_page=False)
    from pathlib import Path
    safe_network = [{**r, 'body': '[REDACTED AUTH]' if '/api/auth/' in r['url'] and r['body'] else r['body']} for r in network if '/api/' in r['url']]
    report = {'results':results,'network':safe_network,'blocked':blocked,'page_errors':errors}
    Path('/app/test_reports/connected_samples_results.json').write_text(json.dumps(report, indent=2))
    print('CONNECTED_RESULTS ' + json.dumps(report))