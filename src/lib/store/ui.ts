"use client";

import { create } from "zustand";

/** Estado de interface da loja (não é persistido): gaveta da sacola. */
type ShopUI = { cartOpen: boolean; openCart: () => void; closeCart: () => void };

export const useShopUI = create<ShopUI>((set) => ({
  cartOpen: false,
  openCart: () => set({ cartOpen: true }),
  closeCart: () => set({ cartOpen: false }),
}));
