'use client';

import { PageBanner } from '@/components/shared/PageBanner';
import { useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { apiCall } from '@/utils/api';
import { useBranches } from '@/lib/queries';
import { userStatusLabel } from '@/lib/auth/accountStatus';
import { GenericDataTable } from '@/components/data-engine';
import { useInvalidateResource } from '@/lib/data-engine/useResource';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { User, UserRole, FilterConfig } from '@mb/shared';
import {
  CreateUserSchema,
  FINANCE_ROLE_LABELS,
  FINANCE_ROLES,
  USER_ROLES,
  isBranchRole,
  type CreateUserInput,
} from '@mb/shared';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { ResetPasswordDialog } from './ResetPasswordDialog';
import { ChangeEmailDialog } from './ChangeEmailDialog';
import { EditUserDialog } from './EditUserDialog';
import { UserDetailsDialog } from './UserDetailsDialog';
import { UserActivity } from './UserActivity';
import { createColumnHelper } from '@tanstack/react-table';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { MoreHorizontal, Pencil, KeyRound, Mail, Eye, Trash2, UserCheck, UserX } from 'lucide-react';

const col = createColumnHelper<User>();

// The four finance roles share one colour: they are one department to everyone
// looking at this list, and what separates them is what they may DO in the
// Finance Ledger, which no user-management screen shows.
const ROLE_COLORS: Record<UserRole, string> = {
  super_admin: 'bg-primary/10 text-primary',
  branch_manager: 'bg-secondary/10 text-secondary',
  production_user: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
  finance_admin: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200',
  finance_manager: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200',
  accountant: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200',
  finance_auditor: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200',
  store_user: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200',
};

export function UsersPage() {
  const { token, user: me } = useAuth();
  const invalidate = useInvalidateResource();
  const branchesQ = useBranches(token);
  const branches = useMemo(() => branchesQ.data ?? [], [branchesQ.data]);
  const [total, setTotal] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [selectedRole, setSelectedRole] = useState<UserRole>('branch_manager');
  const [submitting, setSubmitting] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [dialog, setDialog] = useState<'edit' | 'reset' | 'email' | 'details' | null>(null);

  const form = useForm<CreateUserInput>({
    resolver: zodResolver(CreateUserSchema),
    defaultValues: { email: '', displayName: '', phone: '', username: '', password: '', role: 'branch_manager', branchId: null },
  });

  /** After any write: every cached page of the users list refetches. */
  function load() { void invalidate('users'); }

  const filters = useMemo<FilterConfig[]>(
    () => [
      {
        key: 'role',
        label: 'Role',
        type: 'select',
        placeholder: 'All Roles',
        placement: 'bar',
        options: USER_ROLES.map((r) => ({ value: r, label: r.replace(/_/g, ' ') })),
      },
      {
        key: 'status',
        label: 'Status',
        type: 'select',
        placeholder: 'All',
        placement: 'bar',
        options: [
          { value: 'active', label: 'Active' },
          { value: 'inactive', label: 'Deactivated' },
        ],
      },
      { key: 'branchId', label: 'Branch', type: 'select', placeholder: 'All Branches' },
      { key: 'lastLoginAt', label: 'Last login', type: 'date-range' },
    ],
    [],
  );
  const filterOptions = useMemo(() => ({ branchId: branches.map((b) => ({ value: b.id, label: b.name })) }), [branches]);

  async function onSubmit(data: CreateUserInput) {
    setSubmitting(true);
    try {
      await apiCall('/api/users', { method: 'POST', body: JSON.stringify(data) }, token);
      toast.success('User created');
      setShowForm(false);
      form.reset();
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create user');
    } finally { setSubmitting(false); }
  }

  async function handleDeactivate(id: string, name: string) {
    if (!confirm(`Deactivate ${name}? They are signed out on every device and can no longer sign in. Records they created are kept.`)) return;
    try {
      await apiCall(`/api/users/${id}`, { method: 'DELETE' }, token);
      toast.success(`${name} deactivated`);
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to deactivate user');
    }
  }

  async function handleActivate(id: string, name: string) {
    try {
      await apiCall(`/api/users/${id}/activate`, { method: 'POST' }, token);
      toast.success(`${name} activated`);
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to activate user');
    }
  }

  async function handleDelete(id: string, name: string) {
    if (!confirm(`Permanently delete ${name}? The account is removed from the system and cannot be restored. Records they created are kept.`)) return;
    try {
      await apiCall(`/api/users/${id}/permanent`, { method: 'DELETE' }, token);
      toast.success(`${name} deleted`);
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete user');
    }
  }

  const columns = [
    col.accessor('userCode', { header: 'User ID', enableSorting: false, cell: (info) => <span className="font-mono text-xs whitespace-nowrap">{info.getValue() || '—'}</span> }),
    col.accessor('displayName', {
      header: 'Employee',
      meta: { mobile: 'title' },
      cell: (info) => (
        <div>
          <p className="font-medium">{info.getValue()}</p>
          <p className="text-xs text-muted-foreground">{info.row.original.email}</p>
        </div>
      ),
    }),
    col.accessor('username', { header: 'Username', enableSorting: false, meta: { mobile: 'subtitle' }, cell: (info) => <span className="font-mono text-xs">{info.getValue()}</span> }),
    col.accessor('role', {
      header: 'Role',
      meta: { mobile: 'badge' },
      cell: (info) => (
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize ${ROLE_COLORS[info.getValue()]}`}>
          {info.getValue().replace('_', ' ')}
        </span>
      ),
    }),
    col.accessor('branchName', { header: 'Branch', cell: (info) => info.getValue() || <span className="text-muted-foreground">—</span> }),
    col.accessor('phone', { header: 'Phone', enableSorting: false }),
    col.accessor('status', {
      header: 'Status',
      meta: { mobile: 'badge' },
      cell: (info) => (
        <Badge variant={info.getValue() === 'active' ? 'default' : 'secondary'}>
          {userStatusLabel(info.getValue())}
        </Badge>
      ),
    }),
    col.display({
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => {
        const u = row.original;
        return (
          <div className="flex items-center gap-1">
          {u.status === 'active' ? (
            // Your own account cannot be deactivated; the API refuses it too.
            <Button size="sm" variant="outline" className="text-destructive" disabled={u.id === me?.uid} onClick={() => handleDeactivate(u.id, u.displayName)}>
              <UserX className="h-4 w-4" /> Deactivate
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={() => handleActivate(u.id, u.displayName)}>
              <UserCheck className="h-4 w-4" /> Activate
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="User actions"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MoreHorizontal className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => { setSelectedUser(u); setDialog('edit'); }}>
                <Pencil className="h-4 w-4" /> Edit
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setSelectedUser(u); setDialog('reset'); }}>
                <KeyRound className="h-4 w-4" /> Reset Password
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setSelectedUser(u); setDialog('email'); }}>
                <Mail className="h-4 w-4" /> Change Email Address
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setSelectedUser(u); setDialog('details'); }}>
                <Eye className="h-4 w-4" /> View Details
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => handleDelete(u.id, u.displayName)}>
                <Trash2 className="h-4 w-4" /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          </div>
        );
      },
    }),
  ];

  return (
    <div className="space-y-4">
      <PageBanner
        title="Users"
        note={<>{total === null ? 'Loading…' : `${total.toLocaleString()} total users`}</>}
        actions={<>
        <Button onClick={() => setShowForm(true)}>+ Add User</Button>
        </>}
      />

      <Tabs defaultValue="all">
        <TabsList>
          <TabsTrigger value="all">All Users</TabsTrigger>
          <TabsTrigger value="activity">User Activity</TabsTrigger>
        </TabsList>
        <TabsContent value="all">
          <GenericDataTable<User>
            resource="users"
            columns={columns}
            filters={filters}
            filterOptions={filterOptions}
            searchPlaceholder="Search name, email, username, code…"
            cache="static"
            exportFileName="mountain-bakes-users"
            onPage={(page) => setTotal(page.total)}
            emptyTitle="No users found"
            className="mt-4"
          />
        </TabsContent>
        <TabsContent value="activity">
          <UserActivity token={token} />
        </TabsContent>
      </Tabs>

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="md:max-w-md">
          <DialogHeader><DialogTitle>Create User</DialogTitle></DialogHeader>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 space-y-1">
                <Label>Full Name</Label>
                <Input {...form.register('displayName')} placeholder="Ahmed Khan" />
              </div>
              <div className="space-y-1">
                <Label>Email</Label>
                <Input type="email" {...form.register('email')} placeholder="ahmed@mountainbakes.com" />
              </div>
              <div className="space-y-1">
                <Label>Phone</Label>
                <Input {...form.register('phone')} placeholder="03001234567" />
              </div>
              <div className="space-y-1">
                <Label>Username</Label>
                <Input {...form.register('username')} placeholder="gulshan01" />
              </div>
              <div className="space-y-1">
                <Label>Password</Label>
                <Input type="password" {...form.register('password')} placeholder="Min 8 characters" />
              </div>
              <div className="space-y-1">
                <Label>Role</Label>
                <Select
                  defaultValue="branch_manager"
                  onValueChange={(v) => {
                    const role = v as UserRole;
                    setSelectedRole(role);
                    form.setValue('role', role);
                    if (!isBranchRole(role)) form.setValue('branchId', null);
                  }}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="super_admin">Super Admin</SelectItem>
                    <SelectItem value="branch_manager">Branch Manager</SelectItem>
                    <SelectItem value="production_user">Production User</SelectItem>
                    {/* Dry Items Store keeper. What the account may do beyond the
                        defaults is set on Store → Accounts. */}
                    <SelectItem value="store_user">Store Keeper (Dry Items Store)</SelectItem>
                    {/* Finance Ledger accounts are provisioned here like every
                        other account — the role rides in app_metadata and is what
                        the module's own login checks. Without these four options
                        there is no way to create a finance user at all. */}
                    {FINANCE_ROLES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {FINANCE_ROLE_LABELS[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {isBranchRole(selectedRole) && (
                <div className="space-y-1">
                  <Label>Branch</Label>
                  <Select
                    items={branches.map((b) => ({ value: b.id, label: b.name }))}
                    value={form.watch('branchId') || null}
                    onValueChange={(v) => form.setValue('branchId', (v as string) ?? null)}
                  >
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select branch" /></SelectTrigger>
                    <SelectContent>
                      {branches.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Creating…' : 'Create User'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <ResetPasswordDialog
        key={`reset-${selectedUser?.id ?? 'none'}-${dialog === 'reset'}`}
        user={selectedUser}
        open={dialog === 'reset'}
        onOpenChange={(o) => { if (!o) setDialog(null); }}
        token={token}
        onDone={load}
      />
      <ChangeEmailDialog
        key={`email-${selectedUser?.id ?? 'none'}-${dialog === 'email'}`}
        user={selectedUser}
        open={dialog === 'email'}
        onOpenChange={(o) => { if (!o) setDialog(null); }}
        token={token}
        onDone={load}
      />
      <EditUserDialog
        key={`edit-${selectedUser?.id ?? 'none'}-${dialog === 'edit'}`}
        user={selectedUser}
        branches={branches}
        open={dialog === 'edit'}
        onOpenChange={(o) => { if (!o) setDialog(null); }}
        token={token}
        onDone={load}
      />
      <UserDetailsDialog
        user={selectedUser}
        open={dialog === 'details'}
        onOpenChange={(o) => { if (!o) setDialog(null); }}
      />
    </div>
  );
}
