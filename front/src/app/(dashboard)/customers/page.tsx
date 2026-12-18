export default function CustomersPage() {
  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <header className="flex h-16 items-center justify-between border-b border-border bg-background px-6">
        <h1 className="text-lg font-semibold text-foreground">Customers</h1>
      </header>
      <main className="flex-1 overflow-y-auto p-6">
        <div className="rounded-lg border border-border bg-background p-6">
          <h2 className="text-sm font-semibold text-foreground">Customers</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Customer management will be available in a future update.
          </p>
        </div>
      </main>
    </div>
  );
}
