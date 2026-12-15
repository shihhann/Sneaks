
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import { useAuth } from "./AuthContext";
import {
  getWishlist,
  addToWishlist,
  removeWishlistItem,
} from "../services/wishlistService";

const WishlistContext = createContext(null);

export function WishlistProvider({ children }) {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  const [wishlist, setWishlist] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState("");

  const requestIdRef = useRef(0);

  const isCustomer = isAuthenticated && user?.role === "customer";

  // Fetch wishlist from backend
  const refreshWishlist = useCallback(async () => {
    if (!isCustomer) {
      setWishlist(null);
      return null;
    }

    const requestId = ++requestIdRef.current;

    try {
      setIsLoading(true);
      setError("");

      const data = await getWishlist();

      if (requestId === requestIdRef.current) {
        setWishlist(data);
      }

      return data;
    } catch (err) {
      if (requestId === requestIdRef.current) {
        setError("Unable to load your wishlist.");
      }

      throw err;
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [isCustomer]);

  // Load wishlist when customer authentication is ready
  useEffect(() => {
    if (authLoading) return;

    if (isCustomer) {
      refreshWishlist().catch(() => {});
    } else {
      requestIdRef.current += 1;
      setWishlist(null);
      setError("");
      setIsLoading(false);
    }

    return () => {
      requestIdRef.current += 1;
    };
  }, [authLoading, isCustomer, refreshWishlist]);

  // Add selected product variant to wishlist
  const addVariant = async (variantId) => {
    if (!isCustomer) {
      throw new Error("Customer login is required.");
    }

    try {
      setIsMutating(true);
      setError("");

      const data = await addToWishlist(variantId);
      setWishlist(data);

      return data;
    } catch (err) {
      setError("Unable to add this variant to your wishlist.");
      throw err;
    } finally {
      setIsMutating(false);
    }
  };

  // Remove wishlist item
  const removeItem = async (itemId) => {
    if (!isCustomer) {
      throw new Error("Customer login is required.");
    }

    try {
      setIsMutating(true);
      setError("");

      const data = await removeWishlistItem(itemId);
      setWishlist(data);

      return data;
    } catch (err) {
      setError("Unable to remove this item from your wishlist.");
      throw err;
    } finally {
      setIsMutating(false);
    }
  };

  // Check whether an exact variant is already in wishlist
  const isVariantInWishlist = (variantId) => {
    return Boolean(
      wishlist?.items?.some(
        (item) =>
          Number(item.product_variant.id) === Number(variantId),
      ),
    );
  };

  const value = {
    wishlist,
    items: wishlist?.items || [],
    isLoading,
    isMutating,
    error,
    isCustomer,
    refreshWishlist,
    addVariant,
    removeItem,
    isVariantInWishlist,
  };

  return (
    <WishlistContext.Provider value={value}>
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
  const context = useContext(WishlistContext);

  if (!context) {
    throw new Error("useWishlist must be used inside WishlistProvider");
  }

  return context;
}
