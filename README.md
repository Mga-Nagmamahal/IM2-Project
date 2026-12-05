# Employee Management System

A web-based **Employee Management System (EMS)** designed to simplify employee information management through a centralized platform with CRUD (Create, Read, Update, Delete) operations and role-based access control.

The system provides different levels of access to ensure that employee records and administrative functions are managed securely and efficiently.

## Features

- **Employee Management (CRUD)**
  - Create new employee records.
  - View and search employee information.
  - Update existing employee details.
  - Delete employee records.

- **Role-Based Access Control**
  - Super Admin – Highest level of system authority with full administrative access.
  - Admin – Manages employee records and oversees assigned administrative tasks.
  - Employee – Has limited access to view permitted information.

- **User Authentication**
  - Secure login and logout.
  - Account and session management.
  - Access restrictions based on assigned roles.

- **Dashboard**
  - Centralized overview of the system.
  - Employee statistics and management overview.
  - Role-specific dashboard access.

## User Roles and Permissions

| Feature | Super Admin | Admin | Employee |
|---|:---:|:---:|:---:|
| Access Dashboard | ✓ | ✓ | ✓ |
| View Employees | ✓ | ✓ | Limited |
| Add Employees | ✓ | ✓ | ✗ |
| Edit Employees | ✓ | ✓ | ✗ |
| Delete Employees | ✓ | ✓ | ✗ |
| Manage Admin Accounts | ✓ | ✗ | ✗ |
| Manage User Roles | ✓ | ✗ | ✗ |
| System Administration | ✓ | ✗ | ✗ |

### Role Hierarchy

1. **Super Admin** – Has complete control over the system, including user administration, role assignments, employee records, and system-wide management.
2. **Admin** – Handles employee records and administrative operations but cannot manage Super Admin accounts or system-wide permissions.
3. **Employee** – Has restricted access to permitted employee information and features.

## Technology Stack

*Update this section based on the technologies used in the project.*

- Frontend: HTML, CSS, JavaScript
- Backend: PHP
- Database: MySQL
- Development Environment: XAMPP
- Version Control: Git and GitHub

## Project Structure

```text
employee-management-system/
│
├── config/
│   └── database.php
│
├── assets/
│   ├── css/
│   ├── js/
│   └── images/
│
├── auth/
│   ├── login.php
│   └── logout.php
│
├── dashboard/
│   └── index.php
│
├── employees/
│   ├── index.php
│   ├── add.php
│   ├── edit.php
│   └── delete.php
│
├── users/
│
├── index.php
└── README.md
