import { requirePageUser } from "@/server/auth/pageGuards";
import { CreateOrderForm } from "./CreateOrderForm";

export default async function NewOrderPage() {
  await requirePageUser("CUSTOMER");
  return (
    <div className="max-w-lg">
      <h1 className="mb-6 text-2xl font-semibold">New mailbox order</h1>
      <CreateOrderForm />
    </div>
  );
}
