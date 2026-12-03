"use client";
import { useEffect } from "react";
import { markReadAction } from "@/app/actions";

/** Marks notifications as read shortly after the page is viewed. */
export function MarkRead() {
  useEffect(() => {
    const t = setTimeout(() => void markReadAction(), 1200);
    return () => clearTimeout(t);
  }, []);
  return null;
}
