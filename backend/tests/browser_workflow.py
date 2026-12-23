"""Browser smoke test for a running ResumeIQ frontend and its configured API."""
from io import BytesIO
import os
import re
from secrets import token_urlsafe
import sys
from uuid import uuid4

from docx import Document
from playwright.sync_api import expect, sync_playwright
import pymupdf
from reportlab.pdfgen.canvas import Canvas


ORIGINAL_SUMMARY = 'Computer Science student seeking a backend developer role. I enjoy building reliable services.'


def sample_resume():
    buffer = BytesIO()
    pdf = Canvas(buffer)
    for index, line in enumerate([
        'Casey Example', 'PROFESSIONAL SUMMARY', 'Computer Science student seeking a backend developer role.',
        'I enjoy building reliable services.', 'WORK EXPERIENCE',
        'Built financial dashboards with SQL for a customer support team.',
        'No experience with Tableau.', 'EDUCATION', 'Bachelor of Science',
        'SKILLS SUMMARY', 'Python, Flask',
        'PROJECTS', 'Auction platform',
        'Implemented authentication with Flask-Login and built bid tracking.',
    ]):
        pdf.drawString(45, 760 - 19 * index, line)
    pdf.save()
    return buffer.getvalue()


def run(url):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_EXECUTABLE') or None)
        page = browser.new_page()
        page.goto(url)
        page.get_by_role('button', name='Create an account').click()
        page.get_by_label('Name', exact=True).fill('Casey Example')
        email = f'ui-{uuid4().hex}@example.com'
        page.get_by_label('Email', exact=True).fill(email)
        password = page.get_by_label('Password', exact=True)
        password.fill(token_urlsafe(6))
        expect(password).to_have_attribute('minlength', '8')
        expect(password).to_have_attribute('type', 'password')
        page.get_by_role('button', name='Show password').click()
        expect(password).to_have_attribute('type', 'text')
        page.get_by_role('button', name='Hide password').click()
        expect(password).to_have_attribute('type', 'password')
        page.get_by_label('Remember my email on this device').check()
        page.get_by_role('button', name='Create account', exact=True).click()
        expect(page.locator('.profile-trigger')).to_contain_text('Casey Example', timeout=30000)
        expect(page.get_by_text('Matcher & Optimizer', exact=True)).to_be_visible()
        expect(page.get_by_role('heading', name='Overview', exact=True)).to_be_visible()
        page.get_by_role('button', name='Match a resume').click()
        page.locator('input[type=file]').first.set_input_files(
            {'name': 'example.pdf', 'mimeType': 'application/pdf', 'buffer': sample_resume()}
        )
        resume = page.get_by_label('Candidate resume')
        expect(resume).to_have_value(re.compile('financial dashboards'))
        job = 'Seeking Tableau and SQL experience to build financial dashboards and support reporting.'
        transfer = page.evaluate_handle("""text => {
            const transfer = new DataTransfer();
            transfer.items.add(new File([text], 'job.txt', {type: 'text/plain'}));
            return transfer;
        }""", job)
        page.locator('.file-drop').nth(1).dispatch_event('drop', {'dataTransfer': transfer})
        expect(page.get_by_label('Job description', exact=True)).to_have_value(job)
        page.get_by_label('Tailoring instructions (optional)').fill('Put projects first')
        page.get_by_label('Target job title', exact=True).fill('Financial Analyst')
        expect(page.get_by_role('heading', name='Automatically tailored resume')).to_be_visible()
        tailored = page.locator('section').filter(has=page.get_by_role('heading', name='Automatically tailored resume'))
        expect(tailored.get_by_label('Formatted resume preview')).to_contain_text('Data & analytics: SQL')
        expect(tailored.get_by_label('Formatted resume preview')).to_contain_text(ORIGINAL_SUMMARY)
        expect(tailored).to_contain_text('1 of 2 JD skill keywords matched')
        expect(tailored.locator('.resume-paper-section').first).to_have_text('PROJECTS')
        page.get_by_role('button', name='Analyze and tailor resume').click()
        expect(page.get_by_role('heading', name='Before and after')).to_be_visible(timeout=30000)
        expect(page.get_by_text('missing → missing', exact=True)).to_be_visible(timeout=30000)
        page.get_by_role('button', name='Review and export in optimizer').click()
        editor = page.get_by_label('Editable resume')
        expect(editor).to_have_value(re.compile(r'Target role: Financial Analyst[\s\S]+Data & analytics: SQL'))
        page.get_by_label('Target job description (optional for editing)').fill(
            'Job title: Reporting Analyst\nBuild reporting dashboards with SQL.'
        )
        expect(editor).to_have_value(re.compile(r'Target role: Reporting Analyst[\s\S]+financial dashboards'))
        expect(page.get_by_role('button', name='Put my skills first')).to_have_count(0)
        preview = page.get_by_label('Formatted resume preview')
        expect(preview.locator('.resume-paper-headline')).to_have_text('Reporting Analyst')
        expect(preview).not_to_contain_text('Target role:')
        expect(preview.get_by_text('PROFESSIONAL SUMMARY', exact=True).locator('xpath=following-sibling::*[1]')).to_have_text(
            ORIGINAL_SUMMARY
        )
        page.get_by_text('Professional summary', exact=True).filter(visible=True).click()
        summary_field = page.get_by_label('Professional summary text')
        summary_field.fill('Updated summary from the section editor.')
        expect(preview).to_contain_text('Updated summary from the section editor.')
        summary_field.fill(ORIGINAL_SUMMARY)
        summary_field.blur()
        expect(preview.get_by_text('SKILLS', exact=True).locator('xpath=following-sibling::*[1]')).to_contain_text('Python')
        expect(preview).not_to_contain_text('SKILLS SUMMARY')
        expect(preview).to_contain_text('Implemented authentication with Flask-Login and built bid tracking.')
        page.get_by_label('Your instruction').fill('Replace "Casey Example" with "Casey Sample"')
        page.get_by_role('button', name='Send instruction').click()
        expect(page.get_by_role('textbox', name='Proposed version')).to_have_value(re.compile('Casey Sample'))
        expect(editor).to_have_value(re.compile('financial dashboards'))
        page.get_by_role('button', name='Discard proposal').click()
        page.get_by_role('radio', name='Editorial serif').check()
        expect(page.locator('.resume-paper--editorial')).to_be_visible()
        for fmt in ['PDF', 'DOCX']:
            with page.expect_download() as download:
                page.get_by_role('button', name=f'Export {fmt}').click()
            assert download.value.suggested_filename.endswith(f'.{fmt.lower()}')
            if fmt == 'PDF':
                with pymupdf.open(download.value.path()) as pdf:
                    exported = '\n'.join(item.get_text() for item in pdf)
            else:
                exported = '\n'.join(item.text for item in Document(download.value.path()).paragraphs)
            normalized = ' '.join(exported.split())
            assert f'PROFESSIONAL SUMMARY {ORIGINAL_SUMMARY}' in normalized
            assert f'{ORIGINAL_SUMMARY} SKILLS' in normalized
            assert 'SKILLS SUMMARY' not in exported
        page.get_by_role('button', name='Preview PDF page breaks').click()
        expect(page.get_by_title('PDF page preview')).to_be_visible(timeout=30000)
        page.get_by_role('button', name='Close preview').click()
        page.get_by_role('button', name='Save resume version').click()
        page.get_by_label('Resume title').fill('Financial Analyst')
        page.get_by_label('Company', exact=True).fill('Example Company')
        page.get_by_label('Target role', exact=True).fill('Analyst')
        page.get_by_role('button', name='Save version', exact=True).click()
        expect(page.get_by_role('status')).to_contain_text('Resume version saved.', timeout=30000)
        page.get_by_role('button', name='My Resumes').click()
        expect(page.get_by_text('Financial Analyst', exact=True)).to_be_visible(timeout=30000)
        page.get_by_role('button', name='View versions').click()
        page.get_by_role('button', name='Open in optimizer').click()
        expect(page.get_by_label('Editable resume')).to_have_value(re.compile('financial dashboards'))
        page.locator('.profile-trigger').click()
        page.get_by_role('button', name='Sign out', exact=True).click()
        expect(page.get_by_label('Email', exact=True)).to_have_value(email)
        expect(page.get_by_label('Password', exact=True)).to_have_value('')
        print('Signup, PDF upload, evidence, before/after, templates, export and saved versions passed.')


if __name__ == '__main__':
    run(sys.argv[1])
