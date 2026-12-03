import { eq, ne } from "drizzle-orm";

import { sales } from "@/db/schema";

export const approvedSaleFilter = () => eq(sales.approvalStatus, "approved");
export const stockAffectingSaleFilter = () => ne(sales.approvalStatus, "declined");
