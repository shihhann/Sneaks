import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import {
  ArrowLeft,
  UserRound,
  Mail,
  Phone,
  CalendarDays,
  ShieldCheck,
  MapPin,
  LoaderCircle,
  Ban,
  CheckCircle2,
  Pencil,
  X,
  Save,
  Trash2,
  AlertTriangle,
} from "lucide-react";

import {
  getAdminCustomerDetail,
  blockCustomer,
  unblockCustomer,
  updateAdminCustomer,
  deleteCustomer,
} from "../../services/adminUserService";

function InfoItem({ icon: Icon, label, value }) {
  return (
    <div className="flex items-start gap-3">
      <div className="rounded-lg bg-[#F3EEE7] p-2">
        <Icon size={17} className="text-[#686868]" />
      </div>

      <div className="min-w-0">
        <p className="text-xs text-[#686868]">{label}</p>

        <p className="mt-1 break-words text-sm font-medium text-[#171717]">
          {value || "Not provided"}
        </p>
      </div>
    </div>
  );
}

function AdminCustomerDetailsPage() {
  const { userId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const editOpenedFromNavigation = useRef(false);

  const [customer, setCustomer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Block / Unblock states
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState("");

  // Delete customer states
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // Edit customer states
  const [isEditing, setIsEditing] = useState(false);
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState("");
  const [editSuccess, setEditSuccess] = useState("");

  const [editForm, setEditForm] = useState({
    username: "",
    first_name: "",
    last_name: "",
    email: "",
    phone_number: "",
  });

  // Fetch customer details
  useEffect(() => {
    const fetchCustomer = async () => {
      try {
        setLoading(true);
        setError("");
        setCustomer(null);

        const data = await getAdminCustomerDetail(userId);
        setCustomer(data);
      } catch (err) {
        setError(
          err.response?.data?.detail ||
            "Unable to load customer details. Please try again.",
        );
      } finally {
        setLoading(false);
      }
    };

    fetchCustomer();
  }, [userId]);

  // Open edit form
  const handleEditClick = () => {
    if (!customer) return;

    setEditForm({
      username: customer.username || "",
      first_name: customer.first_name || "",
      last_name: customer.last_name || "",
      email: customer.email || "",
      phone_number: customer.phone_number || "",
    });

    setEditError("");
    setEditSuccess("");
    setIsEditing(true);
  };

  // Automatically open edit form when navigated from listing page
  useEffect(() => {
    if (
      !customer ||
      !location.state?.openEdit ||
      editOpenedFromNavigation.current
    ) {
      return;
    }

    editOpenedFromNavigation.current = true;

    handleEditClick();

    // Clear navigation state to prevent reopening after refresh
    navigate(location.pathname, {
      replace: true,
      state: null,
    });
  }, [customer, location.state, location.pathname, navigate]);

  // Handle form input changes
  const handleEditChange = (event) => {
    const { name, value } = event.target;

    setEditForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // Save customer details
  const handleSaveEdit = async (event) => {
    event.preventDefault();

    if (editLoading) return;

    setEditError("");
    setEditSuccess("");

    const {
      validateEmailAddress,
      validateHumanName,
      validatePhoneNumber,
      validateUsernameValue,
    } = await import("../../utils/validation");

    const validationError =
      validateHumanName(editForm.first_name, { label: "First name", minLength: 2, maxLength: 150, required: true }) ||
      validateHumanName(editForm.last_name, { label: "Last name", minLength: 2, maxLength: 150, required: false }) ||
      validateUsernameValue(editForm.username) ||
      validateEmailAddress(editForm.email) ||
      validatePhoneNumber(editForm.phone_number, { required: false });

    if (validationError) {
      setEditError(validationError);
      return;
    }

    setEditLoading(true);

    try {
      const updatedCustomer = await updateAdminCustomer(customer.id, editForm);

      setCustomer((previous) => ({
        ...previous,
        ...updatedCustomer,
      }));

      setIsEditing(false);
      setEditSuccess("Customer details updated successfully.");
    } catch (err) {
      const responseData = err.response?.data;

      const errorMessage =
        typeof responseData === "string"
          ? responseData
          : responseData?.detail ||
            Object.values(responseData || {})
              .flat()
              .join(" ") ||
            "Unable to update customer details. Please try again.";

      setEditError(errorMessage);
    } finally {
      setEditLoading(false);
    }
  };

  // Cancel editing
  const handleCancelEdit = () => {
    setIsEditing(false);
    setEditError("");
  };

  // Block / Unblock customer
  const handleStatusAction = async () => {
    if (!customer || actionLoading) return;

    setActionLoading(true);
    setActionError("");

    try {
      if (customer.is_active) {
        await blockCustomer(customer.id);
      } else {
        await unblockCustomer(customer.id);
      }

      setCustomer((previous) => ({
        ...previous,
        is_active: !previous.is_active,
      }));

      setShowStatusModal(false);
    } catch (err) {
      setActionError(
        err.response?.data?.detail ||
          err.response?.data?.message ||
          "Unable to update customer status. Please try again.",
      );
    } finally {
      setActionLoading(false);
    }
  };

  // Permanently delete customer
  const handleDeleteCustomer = async () => {
    if (!customer || deleteLoading) return;

    setDeleteLoading(true);
    setDeleteError("");

    try {
      await deleteCustomer(customer.id);

      setShowDeleteModal(false);

      navigate("/admin/customers", {
        replace: true,
      });
    } catch (err) {
      setDeleteError(
        err.response?.data?.detail ||
          err.response?.data?.message ||
          "Unable to delete customer. Please try again.",
      );
    } finally {
      setDeleteLoading(false);
    }
  };

  // Loading state
  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <LoaderCircle className="animate-spin text-[#F62440]" size={30} />
      </div>
    );
  }

  // Error state
  if (error || !customer) {
    return (
      <div className="rounded-xl border border-[#EAE4DC] bg-white p-8 text-center">
        <p className="text-sm text-red-600">{error || "Customer not found."}</p>

        <button
          onClick={() => navigate("/admin/customers")}
          className="mt-5 rounded-lg bg-[#F62440] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#D91D36]"
        >
          Back to Customers
        </button>
      </div>
    );
  }

  const fullName =
    [customer.first_name, customer.last_name].filter(Boolean).join(" ") ||
    customer.username;

  const joinedDate = customer.date_joined
    ? new Date(customer.date_joined).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "Not available";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Back Button */}
      <button
        type="button"
        onClick={() => navigate("/admin/customers")}
        className="group flex items-center gap-2 text-sm font-medium text-[#686868] transition hover:text-[#F62440]"
      >
        <ArrowLeft
          size={17}
          className="transition-transform group-hover:-translate-x-1"
        />
        Back to Customers
      </button>

      {/* Page Heading */}
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#F62440]">
          Customer Management
        </p>

        <h1 className="font-heading text-2xl font-extrabold text-[#171717]">
          Customer Details
        </h1>

        <p className="mt-1 text-sm text-[#686868]">
          View and manage customer account information and addresses.
        </p>
      </div>

      {/* Customer Profile */}
      <section className="rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#F2D9DC] bg-[#FFF0F1] text-xl font-bold text-[#F62440]">
            {customer.profile?.profile_image ? (
              <img
                src={customer.profile.profile_image}
                alt={fullName}
                className="h-full w-full object-cover"
              />
            ) : (
              (fullName?.[0] || "C").toUpperCase()
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold text-[#171717]">{fullName}</h2>

            <p className="mt-1 text-sm text-[#686868]">
              @{customer.username} · Customer ID: {customer.id}
            </p>

            <span
              className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
                customer.is_active
                  ? "bg-[#E8F4EC] text-[#27804A]"
                  : "bg-[#FCEAEC] text-[#C8102E]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  customer.is_active ? "bg-[#27804A]" : "bg-[#C8102E]"
                }`}
              />

              {customer.is_active ? "Active Account" : "Blocked Account"}
            </span>
          </div>

          {/* Customer Actions */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleEditClick}
              disabled={isEditing || deleteLoading}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#F62440] px-5 text-sm font-bold text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#D91D36] hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Pencil size={16} />
              Edit Customer
            </button>

            {/* Block / Unblock Button */}
            <button
              type="button"
              disabled={deleteLoading}
              onClick={() => {
                setActionError("");
                setShowStatusModal(true);
              }}
              className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold transition-all duration-200 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 ${
                customer.is_active
                  ? "border border-[#F5D5DA] bg-[#FFF0F1] text-[#D94B5B] hover:bg-[#FCE1E5]"
                  : "border border-[#CDE8D5] bg-[#EAF5EE] text-[#27804A] hover:bg-[#DDEFE3]"
              }`}
            >
              {customer.is_active ? (
                <Ban size={16} />
              ) : (
                <CheckCircle2 size={16} />
              )}

              {customer.is_active ? "Block Customer" : "Unblock Customer"}
            </button>

            {/* Delete Button */}
            <button
              type="button"
              disabled={isEditing || deleteLoading}
              onClick={() => {
                setDeleteError("");
                setShowDeleteModal(true);
              }}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[#F3C6CC] bg-white px-5 text-sm font-bold text-[#D92D43] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#FFF0F1] hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 size={16} />
              Delete Account
            </button>
          </div>
        </div>
      </section>

      {/* Personal Information */}
      <section className="rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-sm">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#171717]">
              Personal Information
            </h3>

            <p className="mt-1 text-xs text-[#806F68]">
              Customer's basic account information
            </p>
          </div>

          {isEditing && (
            <button
              type="button"
              onClick={handleCancelEdit}
              disabled={editLoading}
              className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-[#686868] transition hover:bg-[#F5F0E9] hover:text-[#F62440] disabled:opacity-50"
            >
              <X size={16} />
              Cancel
            </button>
          )}
        </div>

        {/* Success Message */}
        {editSuccess && (
          <p className="mb-5 rounded-xl border border-green-100 bg-green-50 px-4 py-3 text-sm text-green-700">
            {editSuccess}
          </p>
        )}

        {isEditing ? (
          /* Edit Form */
          <form onSubmit={handleSaveEdit}>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { name: "first_name", label: "First Name" },
                { name: "last_name", label: "Last Name" },
                { name: "username", label: "Username" },
                { name: "email", label: "Email", type: "email" },
                { name: "phone_number", label: "Phone Number" },
              ].map((field) => (
                <div key={field.name}>
                  <label
                    htmlFor={field.name}
                    className="mb-2 block text-sm font-semibold text-[#684E49]"
                  >
                    {field.label}
                  </label>

                  <input
                    id={field.name}
                    name={field.name}
                    type={field.type || "text"}
                    value={editForm[field.name]}
                    onChange={handleEditChange}
                    required={field.name !== "phone_number" && field.name !== "last_name"}
                    maxLength={field.name === "username" ? 30 : 254}
                    disabled={editLoading}
                    className="w-full rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] px-4 py-3 text-sm text-[#171717] outline-none transition placeholder:text-[#A69A93] focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10 disabled:opacity-60"
                  />
                </div>
              ))}
            </div>

            {/* Form Error */}
            {editError && (
              <p className="mt-5 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
                {editError}
              </p>
            )}

            {/* Save Button */}
            <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={handleCancelEdit}
                disabled={editLoading}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#EAE4DC] px-6 py-3 text-sm font-semibold text-[#684E49] transition hover:bg-[#F5F0E9] disabled:opacity-50"
              >
                <X size={16} />
                Cancel
              </button>

              <button
                type="submit"
                disabled={editLoading}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#F62440] px-6 py-3 text-sm font-bold text-white shadow-sm transition-all hover:bg-[#D91D36] hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60"
              >
                {editLoading ? (
                  <LoaderCircle size={17} className="animate-spin" />
                ) : (
                  <Save size={17} />
                )}

                {editLoading ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        ) : (
          /* Customer Information Display */
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <InfoItem
              icon={UserRound}
              label="First Name"
              value={customer.first_name}
            />

            <InfoItem
              icon={UserRound}
              label="Last Name"
              value={customer.last_name}
            />

            <InfoItem
              icon={UserRound}
              label="Username"
              value={customer.username}
            />

            <InfoItem icon={Mail} label="Email" value={customer.email} />

            <InfoItem
              icon={Phone}
              label="Phone Number"
              value={customer.phone_number}
            />

            <InfoItem
              icon={CalendarDays}
              label="Joined Date"
              value={joinedDate}
            />
          </div>
        )}
      </section>

      {/* Account Verification */}
      <section className="rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-sm">
        <h3 className="mb-6 flex items-center gap-2 text-base font-bold text-[#171717]">
          <ShieldCheck size={19} className="text-[#684E49]" />
          Account Verification
        </h3>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-xl bg-[#FFFAF3] p-4">
            <span className="text-sm text-[#686868]">Email Verification</span>

            <span
              className={`text-sm font-semibold ${
                customer.email_verified ? "text-green-700" : "text-red-600"
              }`}
            >
              {customer.email_verified ? "Verified" : "Not Verified"}
            </span>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-[#FFFAF3] p-4">
            <span className="text-sm text-[#686868]">Phone Verification</span>

            <span
              className={`text-sm font-semibold ${
                customer.phone_verified ? "text-green-700" : "text-red-600"
              }`}
            >
              {customer.phone_verified ? "Verified" : "Not Verified"}
            </span>
          </div>
        </div>
      </section>

      {/* Saved Addresses */}
      <section className="rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-sm">
        <h3 className="mb-6 flex items-center gap-2 text-base font-bold text-[#171717]">
          <MapPin size={19} className="text-[#684E49]" />
          Saved Addresses
        </h3>

        {customer.addresses?.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2">
            {customer.addresses.map((address) => (
              <div
                key={address.id}
                className="rounded-xl border border-[#EAE4DC] p-4 transition hover:border-[#D8CCC2]"
              >
                <p className="text-sm font-semibold text-[#171717]">
                  {address.full_name || address.name || "Saved Address"}
                </p>

                <p className="mt-2 whitespace-pre-line text-sm leading-6 text-[#686868]">
                  {[
                    address.address_line_1,
                    address.address_line_2,
                    address.city,
                    address.state,
                    address.postal_code,
                    address.country,
                  ]
                    .filter(Boolean)
                    .join(", ") || "Address details unavailable"}
                </p>

                {address.phone_number && (
                  <p className="mt-2 text-sm text-[#686868]">
                    Phone: {address.phone_number}
                  </p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-xl bg-[#FFFAF3] p-5 text-center text-sm text-[#686868]">
            No saved addresses found.
          </p>
        )}
      </section>

      {/* Block / Unblock Confirmation Modal */}
      {showStatusModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#171717]/40 p-4 backdrop-blur-[3px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !actionLoading) {
              setShowStatusModal(false);
              setActionError("");
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-status-title"
            className="w-full max-w-[430px] rounded-3xl border border-[#EAE4DC] bg-white p-6 shadow-2xl sm:p-7"
          >
            <div
              className={`flex h-13 w-13 items-center justify-center rounded-2xl ${
                customer.is_active
                  ? "bg-[#FFF0F1] text-[#D94B5B]"
                  : "bg-[#EAF5EE] text-[#27804A]"
              }`}
            >
              {customer.is_active ? (
                <Ban size={23} />
              ) : (
                <CheckCircle2 size={23} />
              )}
            </div>

            <h3
              id="customer-status-title"
              className="mt-5 font-heading text-xl font-extrabold text-[#171717]"
            >
              {customer.is_active
                ? "Block this customer?"
                : "Unblock this customer?"}
            </h3>

            <p className="mt-3 text-sm leading-6 text-[#686868]">
              Are you sure you want to{" "}
              {customer.is_active ? "block" : "unblock"}{" "}
              <span className="font-bold text-[#171717]">{fullName}</span>?
              {customer.is_active
                ? " This customer will no longer be able to access protected customer features."
                : " This customer will regain access to their account."}
            </p>

            {actionError && (
              <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
                {actionError}
              </p>
            )}

            <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => {
                  setShowStatusModal(false);
                  setActionError("");
                }}
                className="rounded-xl border border-[#EAE4DC] px-5 py-3 text-sm font-semibold text-[#686868] transition hover:bg-[#F8F5F0] disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={actionLoading}
                onClick={handleStatusAction}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white transition disabled:cursor-not-allowed disabled:opacity-60 ${
                  customer.is_active
                    ? "bg-[#F62440] hover:bg-[#D91D36]"
                    : "bg-[#27804A] hover:bg-[#1D6539]"
                }`}
              >
                {actionLoading && (
                  <LoaderCircle size={16} className="animate-spin" />
                )}

                {actionLoading
                  ? "Please wait..."
                  : customer.is_active
                    ? "Confirm Block"
                    : "Confirm Unblock"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Delete Confirmation Modal */}
      {showDeleteModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#171717]/50 p-4 backdrop-blur-[3px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deleteLoading) {
              setShowDeleteModal(false);
              setDeleteError("");
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="customer-delete-title"
            aria-describedby="customer-delete-description"
            className="w-full max-w-[440px] rounded-3xl border border-[#EAE4DC] bg-white p-6 shadow-2xl sm:p-7"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF0F1] text-[#D92D43]">
              <AlertTriangle size={25} />
            </div>

            <h3
              id="customer-delete-title"
              className="mt-5 font-heading text-xl font-extrabold text-[#171717]"
            >
              Permanently delete account?
            </h3>

            <p
              id="customer-delete-description"
              className="mt-3 text-sm leading-6 text-[#686868]"
            >
              Are you sure you want to permanently delete{" "}
              <span className="font-bold text-[#171717]">{fullName}</span>? This
              action cannot be undone.
            </p>

            <div className="mt-4 rounded-xl border border-[#F3D4D8] bg-[#FFF7F7] p-4">
              <p className="text-xs leading-5 text-[#A12B3B]">
                The customer's account, profile and saved addresses will be
                permanently removed. This action cannot be reversed through the
                admin dashboard.
              </p>
            </div>

            {deleteError && (
              <p className="mt-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
                {deleteError}
              </p>
            )}

            <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={deleteLoading}
                onClick={() => {
                  setShowDeleteModal(false);
                  setDeleteError("");
                }}
                className="rounded-xl border border-[#EAE4DC] px-5 py-3 text-sm font-semibold text-[#686868] transition hover:bg-[#F8F5F0] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={deleteLoading}
                onClick={handleDeleteCustomer}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D92D43] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#B91F35] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {deleteLoading ? (
                  <LoaderCircle size={16} className="animate-spin" />
                ) : (
                  <Trash2 size={16} />
                )}

                {deleteLoading ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminCustomerDetailsPage;
