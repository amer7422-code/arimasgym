# HR-EDIT-08: a clear Edit button on each user in the user list

Status: requested by the owner on 2026-12-17 ("يجب اضافة زر تعديل علي المستخدم داخل قائمة المستخدمين"). No migration and no new route.

## Found on main before this change
- Each row in the user list had a button labelled "ملف الموظف" (employee file). It opened an inline panel that already edits:
  - name, phone, email, gender, default home page and classifications;
  - the photo;
  - roles and branches;
  - a temporary password;
  - active or disabled status.
- The label did not say that the panel edits the user.
- The staff account and the employee profile each store a name. Editing the account name left the HR name unchanged, so attendance, shifts, leave, payroll and reports kept showing the old name.

## Change
- The row button now reads **تعديل** (Edit), with a pencil icon, when the reader may edit that user: `staff.update` for another user, or `staff.self.update` for their own row. Otherwise it reads **التفاصيل** (Details). Its accessible name includes the user's name.
- When an account's name changes, the linked employee profile gets the same name in the same transaction. HR makes the write through `EmployeesService.renameForStaffInTransaction`, which writes the audit entry `HR_EMPLOYEE_UPDATED` and the event `hr.employee.updated`. Neither the audit entry nor the event holds the name.

## Customization
The button follows the per-role edit permissions in Roles. A separate Settings switch would need a new column, which means a migration. That is left for the owner to decide.
