'use client';

import { useCurrentUser } from '@/features/auth/api/auth.queries';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  TrendingUp,
  Clock,
  DollarSign,
  AlertCircle,
} from 'lucide-react';

const statCards = [
  {
    title: 'Total Orders',
    value: '—',
    change: '0%',
    icon: ShoppingCart,
    description: 'No orders yet',
  },
  {
    title: 'Total Revenue',
    value: '—',
    change: '0%',
    icon: DollarSign,
    description: 'Revenue statistics coming soon',
  },
  {
    title: 'Active Customers',
    value: '—',
    change: '0%',
    icon: Users,
    description: 'Add your first customer',
  },
  {
    title: 'Products',
    value: '—',
    change: '0%',
    icon: Package,
    description: 'Start adding products',
  },
];

const recentActivity = [
  {
    title: 'Account created',
    description: 'Your BrandFlow account has been set up',
    time: 'Just now',
    icon: LayoutDashboard,
  },
  {
    title: 'Email verified',
    description: 'Your email address has been verified',
    time: 'Just now',
    icon: TrendingUp,
  },
];

export default function DashboardPage() {
  const { data: user, isPending } = useCurrentUser();

  if (isPending) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="h-8 w-8 rounded-full bg-primary animate-pulse" />
          <p className="text-sm text-muted-foreground">Loading dashboard…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <header className="flex h-16 items-center justify-between border-b border-border bg-background px-6">
        <div className="flex items-center gap-4">
          <h1 className="text-lg font-semibold text-foreground text-balance">
            Dashboard
          </h1>
        </div>
        <div className="flex items-center gap-4">
          <div className="hidden md:flex items-center gap-3 px-2 py-1 rounded-lg border border-muted/50 bg-muted/50">
            <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-sm font-medium">
              {user?.email?.[0]?.toUpperCase() ?? '?'}
            </div>
            <div className="flex flex-col">
              <p className="text-sm font-medium text-foreground truncate">
                {user?.email ?? 'User'}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {user?.role ?? 'User'}
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-6">
        <div className="mb-6">
          <h2 className="text-xl font-semibold text-foreground">
            Welcome back, {user?.email?.split('@')[0] ?? 'there'}!
          </h2>
          <p className="text-sm text-muted-foreground">
            Here&apos;s what&apos;s happening with your brand today.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          {statCards.map((stat) => (
            <Card key={stat.title}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">{stat.title}</CardTitle>
                <stat.icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="flex items-baseline gap-1">
                  <span className="text-2xl font-bold">{stat.value}</span>
                  <span className="text-xs text-muted-foreground">
                    {stat.change}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  {stat.description}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
          <Card className="col-span-1 lg:col-span-2">
            <CardHeader>
              <CardTitle>Recent Activity</CardTitle>
              <CardDescription>
                Latest actions in your BrandFlow account
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {recentActivity.map((activity) => (
                  <div
                    key={activity.title}
                    className="flex items-start gap-3"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-muted-foreground shrink-0">
                      <activity.icon className="h-4 w-4" />
                    </div>
                    <div className="flex flex-col">
                      <p className="text-sm font-medium text-foreground">
                        {activity.title}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {activity.description}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {activity.time}
                      </p>
                    </div>
                  </div>
                ))}
                <div className="flex items-center justify-center py-8">
                  <AlertCircle className="h-4 w-4 text-muted-foreground" />
                  <p className="ml-2 text-sm text-muted-foreground">
                    No recent activity yet. Your activity will appear here when
                    you start using the CRM.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Quick Actions</CardTitle>
              <CardDescription>
                Get started with BrandFlow
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-accent cursor-pointer transition-colors">
                <Package className="h-5 w-5 text-muted-foreground" />
                <div className="flex flex-col">
                  <p className="text-sm font-medium text-foreground">
                    Add Products
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Start adding your products
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-accent cursor-pointer transition-colors">
                <Users className="h-5 w-5 text-muted-foreground" />
                <div className="flex flex-col">
                  <p className="text-sm font-medium text-foreground">
                    Add Customers
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Import your customer list
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-accent cursor-pointer transition-colors">
                <Clock className="h-5 w-5 text-muted-foreground" />
                <div className="flex flex-col">
                  <p className="text-sm font-medium text-foreground">
                    Create Order
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Record your first order
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
