import { useCallback, useEffect, useState } from "react";
import {
  Search,
  Plus,
  RefreshCw,
  Layers,
  Pencil,
  Trash2,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  X,
  ImagePlus,
  FolderOpen,
} from "lucide-react";

import {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  getDeletedCategories,
  restoreCategory,
} from "../../services/categoryService";

const PAGE_SIZE = 10;

function getErrorMessage(error) {
  const data = error.response?.data;

  if (!data) {
    return "Something went wrong. Please try again.";
  }

  if (typeof data.detail === "string") {
    return data.detail;
  }

  return Object.entries(data)
    .map(([field, messages]) => {
      const message = Array.isArray(messages)
        ? messages.join(" ")
        : String(messages);

      return `${field}: ${message}`;
    })
    .join("\n");
}

function StatusBadge({ isActive }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${
        isActive ? "bg-[#EAF5EE] text-[#27804A]" : "bg-[#FFF0F1] text-[#D94B5B]"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          isActive ? "bg-[#27804A]" : "bg-[#D94B5B]"
        }`}
      />
      {isActive ? "Active" : "Inactive"}
    </span>
  );
}

function CategoryModal({ category, onClose, onSave, saving }) {
  const [name, setName] = useState(category?.name || "");
  const [slug, setSlug] = useState(category?.slug || "");
  const [description, setDescription] = useState(category?.description || "");
  const [displayOrder, setDisplayOrder] = useState(
    String(category?.display_order ?? 0),
  );
  const [isActive, setIsActive] = useState(category?.is_active ?? true);
  const [image, setImage] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (!name.trim() || !slug.trim()) {
      setError("Category name and slug are required.");
      return;
    }

    if (!/^[-a-zA-Z0-9_]+$/.test(slug.trim())) {
      setError("Slug may only contain letters, numbers, hyphens, and underscores.");
      return;
    }

    const displayOrderStr = String(displayOrder ?? "").trim();
    if (
      displayOrderStr === "" ||
      !Number.isInteger(Number(displayOrderStr)) ||
      Number(displayOrderStr) < 0
    ) {
      setError("Display order must be a non-negative whole number.");
      return;
    }

    const formData = new FormData();

    formData.append("name", name.trim());
    formData.append("slug", slug.trim());
    formData.append("description", description.trim());
    formData.append("display_order", displayOrder);
    formData.append("is_active", String(isActive));

    if (image) {
      formData.append("image", image);
    }

    if (removeImage) {
      formData.append("remove_image", "true");
    }

    try {
      await onSave(formData);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div className="my-auto w-full max-w-xl rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#EAE4DC] px-6 py-5">
          <div>
            <h3 className="font-heading text-xl font-bold text-[#171717]">
              {category ? "Edit Category" : "Add Category"}
            </h3>
            <p className="mt-1 text-xs text-[#99918A]">
              Enter the category information below.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg p-2 text-[#686868] transition hover:bg-[#F3EEE7]"
            aria-label="Close modal"
          >
            <X size={19} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          {error && (
            <div className="whitespace-pre-line rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="mb-2 block text-sm font-semibold text-[#171717]">
              Category Name *
            </label>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
              required
              placeholder="e.g. Sneakers"
              className="h-11 w-full rounded-xl border border-[#EAE4DC] px-4 text-sm outline-none transition focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-[#171717]">
              Slug *
            </label>
            <input
              value={slug}
              onChange={(event) => setSlug(event.target.value)}
              maxLength={120}
              required
              placeholder="e.g. sneakers"
              className="h-11 w-full rounded-xl border border-[#EAE4DC] px-4 text-sm outline-none transition focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-[#171717]">
              Description
            </label>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              placeholder="Write a short category description..."
              className="w-full resize-y rounded-xl border border-[#EAE4DC] px-4 py-3 text-sm outline-none transition focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-[#171717]">
              Category Image
            </label>

            {category?.image && !removeImage && (
              <div className="mb-3 flex items-center gap-3 rounded-xl border border-[#EAE4DC] p-3">
                <img
                  src={category.image}
                  alt={category.name}
                  className="h-14 w-14 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#171717]">
                    Current image
                  </p>
                  <p className="mt-1 text-xs text-[#99918A]">
                    Upload a replacement or remove this image.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRemoveImage(true);
                    setImage(null);
                  }}
                  className="text-xs font-semibold text-[#D94B5B] hover:underline"
                >
                  Remove
                </button>
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-[#D9D0C6] bg-[#FFFCF8] p-4 transition hover:border-[#F62440]">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF0F1] text-[#F62440]">
                <ImagePlus size={19} />
              </span>

              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-[#171717]">
                  {image ? image.name : "Choose an image"}
                </span>
                <span className="mt-1 block text-xs text-[#99918A]">
                  JPEG, PNG or WEBP. Maximum 5 MB.
                </span>
              </span>

              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(event) => {
                  const selectedFile = event.target.files?.[0];

                  if (selectedFile) {
                    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
                    if (!allowedTypes.includes(selectedFile.type)) {
                      setError("Category image must be a JPEG, PNG, or WEBP file.");
                      event.target.value = "";
                      return;
                    }
                    if (selectedFile.size > 5 * 1024 * 1024) {
                      setError("Category image size cannot exceed 5 MB.");
                      event.target.value = "";
                      return;
                    }
                    setError("");
                    setImage(selectedFile);
                    setRemoveImage(false);
                  }
                }}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-semibold text-[#171717]">
                Display Order
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={displayOrder}
                onChange={(event) => setDisplayOrder(event.target.value)}
                className="h-11 w-full rounded-xl border border-[#EAE4DC] px-4 text-sm outline-none focus:border-[#F62440]"
              />
            </div>

            <div className="flex items-center gap-3 pt-7">
              <input
                id="category-active"
                type="checkbox"
                checked={isActive}
                onChange={(event) => setIsActive(event.target.checked)}
                className="h-4 w-4 accent-[#F62440]"
              />
              <label
                htmlFor="category-active"
                className="text-sm font-medium text-[#686868]"
              >
                Active category
              </label>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-3 border-t border-[#EAE4DC] pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="h-11 rounded-xl border border-[#EAE4DC] px-5 text-sm font-semibold text-[#686868] hover:bg-[#F8F5F0] disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#F62440] px-6 text-sm font-semibold text-white transition hover:bg-[#D91D36] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving && <LoaderCircle size={16} className="animate-spin" />}
              {saving
                ? "Saving..."
                : category
                  ? "Save Changes"
                  : "Create Category"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AdminCategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [showDeleted, setShowDeleted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = {
        page,
        page_size: PAGE_SIZE,
      };

      if (search) {
        params.search = search;
      }

      const data = showDeleted
        ? await getDeletedCategories(params)
        : await getCategories(params);

      setCategories(data.results || []);
      setTotalCount(data.count || 0);
    } catch (err) {
      setCategories([]);
      setTotalCount(0);
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, search, showDeleted]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const handleSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const clearSearch = () => {
    setSearchInput("");
    setSearch("");
    setPage(1);
  };

  const openCreateModal = () => {
    setSelectedCategory(null);
    setModalOpen(true);
  };

  const openEditModal = (category) => {
    setSelectedCategory(category);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    setModalOpen(false);
    setSelectedCategory(null);
  };

  const handleSave = async (formData) => {
    setSaving(true);

    try {
      if (selectedCategory) {
        await updateCategory(selectedCategory.id, formData);
        setNotice("Category updated successfully.");
      } else {
        await createCategory(formData);
        setNotice("Category created successfully.");
      }

      setModalOpen(false);
      setSelectedCategory(null);
      setPage(1);
      setSearch("");
      setSearchInput("");

      // Refresh using the latest unfiltered page.
      const data = showDeleted
        ? await getDeletedCategories({ page: 1, page_size: PAGE_SIZE })
        : await getCategories({ page: 1, page_size: PAGE_SIZE });

      setCategories(data.results || []);
      setTotalCount(data.count || 0);
    } catch (err) {
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (categoryId) => {
    setSaving(true);
    setError("");
    setNotice("");

    try {
      await deleteCategory(categoryId);
      setNotice("Category moved to deleted categories.");
      setConfirmAction(null);
      await loadCategories();
    } catch (err) {
      setError(getErrorMessage(err));
      setConfirmAction(null);
    } finally {
      setSaving(false);
    }
  };

  const handleRestore = async (categoryId) => {
    setSaving(true);
    setError("");
    setNotice("");

    try {
      await restoreCategory(categoryId);
      setNotice("Category restored successfully.");
      setConfirmAction(null);
      await loadCategories();
    } catch (err) {
      setError(getErrorMessage(err));
      setConfirmAction(null);
    } finally {
      setSaving(false);
    }
  };

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);
  const activeCount = categories.filter(
    (category) => category.is_active,
  ).length;
  const inactiveCount = categories.filter(
    (category) => !category.is_active,
  ).length;

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-7">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#FFF0F1] px-3 py-1.5">
            <Layers size={13} className="text-[#F62440]" />
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#F62440]">
              Catalog Management
            </span>
          </div>

          <h2 className="font-heading text-3xl font-extrabold tracking-tight text-[#171717] sm:text-[34px]">
            Categories
          </h2>

          <p className="mt-2 max-w-xl text-sm leading-6 text-[#686868]">
            Organize your store products into categories and manage their
            visibility.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={loadCategories}
            disabled={loading}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#686868] transition hover:border-[#F62440] hover:text-[#F62440] disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>

          {!showDeleted && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#F62440] px-4 text-sm font-semibold text-white transition hover:bg-[#D91D36]"
            >
              <Plus size={17} />
              Add Category
            </button>
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5">
          <p className="text-sm font-medium text-[#686868]">
            {showDeleted ? "Deleted Categories" : "Total Categories"}
          </p>
          <p className="mt-3 font-heading text-3xl font-extrabold text-[#171717]">
            {totalCount}
          </p>
          <p className="mt-2 text-xs text-[#99918A]">
            {showDeleted ? "In the deleted list" : "Matching categories"}
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5">
          <p className="text-sm font-medium text-[#686868]">
            Active on this page
          </p>
          <p className="mt-3 font-heading text-3xl font-extrabold text-[#27804A]">
            {showDeleted ? "—" : activeCount}
          </p>
          <p className="mt-2 text-xs text-[#99918A]">Current page only</p>
        </div>

        <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5">
          <p className="text-sm font-medium text-[#686868]">
            Inactive on this page
          </p>
          <p className="mt-3 font-heading text-3xl font-extrabold text-[#D94B5B]">
            {showDeleted ? "—" : inactiveCount}
          </p>
          <p className="mt-2 text-xs text-[#99918A]">Current page only</p>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white">
        <div className="flex flex-col gap-5 border-b border-[#EAE4DC] p-5 sm:p-6 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="font-heading text-lg font-bold text-[#171717]">
                {showDeleted ? "Deleted Categories" : "Category Directory"}
              </h3>

              <span className="rounded-full bg-[#F3EEE7] px-2.5 py-1 text-[10px] font-bold text-[#686868]">
                {totalCount}
              </span>

              <button
                type="button"
                onClick={() => {
                  setShowDeleted((current) => !current);
                  setPage(1);
                  setSearch("");
                  setSearchInput("");
                  setNotice("");
                  setError("");
                }}
                className="text-xs font-semibold text-[#F62440] hover:underline"
              >
                {showDeleted
                  ? "View active categories"
                  : "View deleted categories"}
              </button>
            </div>

            <p className="mt-1.5 text-xs text-[#99918A]">
              {showDeleted
                ? "Restore previously deleted categories."
                : "Create, edit and organize your store categories."}
            </p>
          </div>

          <form
            onSubmit={handleSearch}
            className="flex h-11 min-w-0 items-center gap-2 rounded-xl border border-[#EAE4DC] bg-[#FFFCF8] px-3 transition focus-within:border-[#F62440] focus-within:ring-2 focus-within:ring-[#F62440]/10 sm:w-[340px]"
          >
            <Search size={17} className="shrink-0 text-[#99918A]" />

            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search categories..."
              className="min-w-0 flex-1 bg-transparent text-sm text-[#171717] outline-none placeholder:text-[#A69A93]"
              aria-label="Search categories"
            />

            {searchInput && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Clear search"
                className="rounded-lg p-1 text-[#99918A] hover:bg-[#F3EEE7]"
              >
                <X size={15} />
              </button>
            )}

            <button
              type="submit"
              className="rounded-lg bg-[#F62440] px-3 py-2 text-xs font-bold text-white hover:bg-[#D91D36]"
            >
              Search
            </button>
          </form>
        </div>

        {notice && (
          <div className="border-b border-green-100 bg-green-50 px-5 py-3 text-sm text-green-700">
            {notice}
          </div>
        )}

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-100 bg-red-50 px-5 py-4">
            <p className="whitespace-pre-line text-sm text-red-700">{error}</p>
            <button
              type="button"
              onClick={loadCategories}
              className="text-sm font-semibold text-red-700 underline"
            >
              Retry
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] border-collapse text-left">
            <thead>
              <tr className="bg-[#FAF8F4] text-[10px] font-bold uppercase tracking-[0.13em] text-[#99918A]">
                <th className="px-6 py-4">Category</th>
                <th className="px-6 py-4">Slug</th>
                <th className="px-6 py-4">Display Order</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#F3EEE7]">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-20 text-center">
                    <LoaderCircle
                      size={27}
                      className="mx-auto animate-spin text-[#F62440]"
                    />
                    <p className="mt-3 text-sm text-[#686868]">
                      Loading categories...
                    </p>
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-6 py-16 text-center text-sm text-[#686868]"
                  >
                    Category data could not be loaded.
                  </td>
                </tr>
              ) : categories.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-20 text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F3EEE7]">
                      <FolderOpen size={25} className="text-[#99918A]" />
                    </div>
                    <p className="mt-4 font-heading text-base font-bold text-[#171717]">
                      No categories found
                    </p>
                    <p className="mt-1 text-xs text-[#99918A]">
                      Try another search or create a new category.
                    </p>
                  </td>
                </tr>
              ) : (
                categories.map((category) => (
                  <tr
                    key={category.id}
                    className="transition-colors hover:bg-[#FFFCF8]"
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        {category.image ? (
                          <img
                            src={category.image}
                            alt={category.name}
                            className="h-11 w-11 shrink-0 rounded-xl border border-[#EAE4DC] object-cover"
                          />
                        ) : (
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFF0F1] text-[#F62440]">
                            <Layers size={19} />
                          </div>
                        )}

                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#171717]">
                            {category.name}
                          </p>
                          <p className="mt-1 max-w-[240px] truncate text-xs text-[#99918A]">
                            {category.description || "No description"}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-6 py-4">
                      <span className="rounded-lg bg-[#F8F5F0] px-2.5 py-1.5 text-xs font-semibold text-[#686868]">
                        {category.slug}
                      </span>
                    </td>

                    <td className="px-6 py-4 text-sm text-[#686868]">
                      {category.display_order}
                    </td>

                    <td className="px-6 py-4">
                      {showDeleted ? (
                        <span className="rounded-full bg-[#F3EEE7] px-3 py-1.5 text-xs font-semibold text-[#686868]">
                          Deleted
                        </span>
                      ) : (
                        <StatusBadge isActive={category.is_active} />
                      )}
                    </td>

                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end gap-2">
                        {showDeleted ? (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                type: "restore",
                                category,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#EAF5EE] px-3 py-2 text-xs font-semibold text-[#27804A] hover:bg-[#D9EDDF]"
                          >
                            <RotateCcw size={14} />
                            Restore
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(category)}
                              title="Edit category"
                              aria-label={`Edit ${category.name}`}
                              className="rounded-lg bg-[#FFF0F1] p-2 text-[#F62440] hover:bg-[#FCE1E5]"
                            >
                              <Pencil size={15} />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setConfirmAction({
                                  type: "delete",
                                  category,
                                })
                              }
                              title="Delete category"
                              aria-label={`Delete ${category.name}`}
                              className="rounded-lg bg-[#FFF0F1] p-2 text-[#D94B5B] hover:bg-[#FCE1E5]"
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-4 border-t border-[#EAE4DC] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-xs text-[#99918A]">
            Showing{" "}
            <span className="font-bold text-[#171717]">
              {totalCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}
              {"–"}
              {Math.min(page * PAGE_SIZE, totalCount)}
            </span>{" "}
            of <span className="font-bold text-[#171717]">{totalCount}</span>{" "}
            categories
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1 || loading}
              aria-label="Previous page"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#EAE4DC] text-[#686868] hover:border-[#F62440] hover:text-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft size={17} />
            </button>

            <span className="min-w-[105px] text-center text-xs font-semibold text-[#686868]">
              Page {totalPages === 0 ? 0 : page} of {totalPages}
            </span>

            <button
              type="button"
              onClick={() =>
                setPage((current) => Math.min(totalPages, current + 1))
              }
              disabled={page >= totalPages || loading}
              aria-label="Next page"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#EAE4DC] text-[#686868] hover:border-[#F62440] hover:text-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      </section>

      {modalOpen && (
        <CategoryModal
          category={selectedCategory}
          onClose={closeModal}
          onSave={handleSave}
          saving={saving}
        />
      )}

      {confirmAction && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="font-heading text-lg font-bold text-[#171717]">
              {confirmAction.type === "delete"
                ? "Delete Category?"
                : "Restore Category?"}
            </h3>

            <p className="mt-2 text-sm leading-6 text-[#686868]">
              {confirmAction.type === "delete"
                ? `Are you sure you want to move "${confirmAction.category.name}" to deleted categories?`
                : `Restore "${confirmAction.category.name}"?`}
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmAction(null)}
                className="h-10 rounded-xl border border-[#EAE4DC] px-4 text-sm font-semibold text-[#686868] hover:bg-[#F8F5F0]"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  confirmAction.type === "delete"
                    ? handleDelete(confirmAction.category.id)
                    : handleRestore(confirmAction.category.id)
                }
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#F62440] px-4 text-sm font-semibold text-white hover:bg-[#D91D36] disabled:opacity-50"
              >
                {saving && <LoaderCircle size={15} className="animate-spin" />}
                {confirmAction.type === "delete" ? "Delete" : "Restore"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminCategoriesPage;
