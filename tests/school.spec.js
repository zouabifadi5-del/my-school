const { test, expect } = require('@playwright/test');

const API = 'https://my-school-api.zouabifadi5.workers.dev';
const schoolFixture = {
  version: 1,
  levels: [{ id: 'L1', name: 'مستوى 1', subjects: [{ id: 'SUB1', name: 'العربية', coefficient: 1 }] }],
  classes: [{ id: 'C1', levelId: 'L1', name: 'القسم الأول' }],
  students: [{
    id: 'ST1', classId: 'C1', name: 'تلميذ تجريبي', code: 'MS-000001',
    birth: '', gender: '', guardian: '', phone: '', address: '',
    subjects: [{ id: 'SUB1', name: 'العربية', coefficient: 1 }]
  }],
  teachers: [{ id: 'T1', code: '1234567', name: 'معلّم', surname: 'تجريبي' }],
  teacherAssignments: [{ id: 'AS1', teacherId: 'T1', classId: 'C1', levelId: 'L1', subjectId: 'SUB1', subjectName: 'العربية' }],
  terms: ['الثلاثي الأول', 'الثلاثي الثاني', 'الثلاثي الثالث'],
  grades: [],
  attendance: [{ id: 'AT1', studentId: 'ST1', subjectId: 'SUB1', date: '2026-12-01', status: 'غائب' }],
  assessments: [],
  notes: [],
  subjectCatalog: []
};

async function mockSchoolApi(page) {
  await page.route(`${API}/api/**`, async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/api/login' && request.method() === 'POST') {
      const body = request.postDataJSON();
      if (body.username !== 'admin' || body.password !== 'admin') {
        return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'بيانات الدخول غير صحيحة' }) });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ token: 'playwright-test-token', role: body.role, userId: 'T1' })
      });
    }
    if (url.pathname === '/api/state' && request.method() === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: schoolFixture, revision: 1 })
      });
    }
    if (url.pathname === '/api/state' && request.method() === 'PUT') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ revision: 2 })
      });
    }
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'Unmocked test API route' }) });
  });
}

async function loginAs(page, role) {
  await mockSchoolApi(page);
  await page.goto('/');
  await page.locator(`[data-role="${role}"]`).click();
  await page.locator('#username').fill('admin');
  await page.locator('#password').fill('admin');
  await page.locator('#login-form button').click();
}

test('manager can sign in and find the central student record', async ({ page }) => {
  await loginAs(page, 'manager');
  await expect(page.getByRole('heading', { name: 'لوحة إدارة المدرسة' })).toBeVisible();
  await page.locator('#open-students').click();
  await expect(page.getByRole('heading', { name: 'إدارة التلاميذ' })).toBeVisible();
  await expect(page.getByText('تلميذ تجريبي')).toBeVisible();
  await expect(page.getByText('MS-000001')).toBeVisible();
});

test('teacher demo shows only the assigned section and subject', async ({ page }) => {
  await loginAs(page, 'teacher');
  await expect(page.getByRole('heading', { name: 'واجهة المعلّم — وضع الاختبار' })).toBeVisible();
  await expect(page.getByText('القسم الأول')).toBeVisible();
  await expect(page.getByText('العربية')).toBeVisible();
});

test('parent demo displays the linked student and absence information', async ({ page }) => {
  await loginAs(page, 'parent');
  await expect(page.getByRole('heading', { name: 'واجهة وليّ الأمر — وضع الاختبار' })).toBeVisible();
  await expect(page.getByText('تلميذ تجريبي')).toBeVisible();
  await expect(page.getByText('مجموع الغيابات المسجلة: 1')).toBeVisible();
});

test('invalid credentials show an error without entering the app', async ({ page }) => {
  await mockSchoolApi(page);
  await page.goto('/');
  await page.locator('[data-role="manager"]').click();
  await page.locator('#username').fill('admin');
  await page.locator('#password').fill('wrong-password');
  await page.locator('#login-form button').click();
  await expect(page.locator('#login-error')).toContainText('بيانات الدخول غير صحيحة');
  await expect(page.getByRole('heading', { name: 'لوحة إدارة المدرسة' })).toHaveCount(0);
});

test('login controls remain visible at a mobile viewport', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-role="manager"]')).toBeVisible();
  await expect(page.locator('[data-role="teacher"]')).toBeVisible();
  await expect(page.locator('[data-role="parent"]')).toBeVisible();
});
