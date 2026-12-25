"use client";

import { useRef } from "react";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import {
  UserManagementPanel,
  type UserManagementPanelHandle,
} from "./UserManagementPanel";
import type { UserListItem } from "@/features/users/schemas";

type Props = {
  initialUsers: UserListItem[];
  currentUserId: string;
  todayAttendanceCounts: { present: number; onLeave: number };
  initialOpenMode?: "create" | "edit";
  returnPath?: string;
};

export default function UserManagementPanelClient(props: Props) {
  const ref = useRef<UserManagementPanelHandle | null>(null);

  return (
    <>
      <PageHeader
        title="Employee management"
        titleClassName="text-3xl tracking-normal"
        className="items-center"
        actions={
        <div className="flex items-center justify-end gap-3">
          <div className="inline-flex overflow-hidden rounded-lg border border-slate-200 bg-white">
            <Button
              variant="secondary"
              onClick={() => ref.current?.triggerImportClick()}
              type="button"
              className="rounded-none border-0 border-r border-slate-200"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1.5}
                stroke="currentColor"
                className="size-4"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5"
                />
              </svg>
              Import
            </Button>

            <Button
              variant="secondary"
              onClick={() => ref.current?.downloadEmployees()}
              type="button"
              className="rounded-none border-0"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1.5}
                stroke="currentColor"
                className="size-4"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3"
                />
              </svg>
              Export
            </Button>
          </div>
          <Button onClick={() => ref.current?.goToAddEmployee()}>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              stroke-width="1.5"
              stroke="currentColor"
              className="size-4"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M12 4.5v15m7.5-7.5h-15"
              />
            </svg>
            Add Employee
          </Button>
        </div>
        }
      />

      <UserManagementPanel
        ref={ref}
        {...props}
        visibleRows={5}
        fetchCount={5}
        hideDefaultControls
      />
    </>
  );
}
