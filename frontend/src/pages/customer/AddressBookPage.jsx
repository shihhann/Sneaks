import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Home,
  BriefcaseBusiness,
  MapPin,
  Plus,
  Pencil,
  Trash2,
  X,
  LoaderCircle,
  MapPinned,
} from "lucide-react";
import { Link } from "react-router";

import CustomerNavbar from "../../components/customer/CustomerNavbar";
import CustomerFooter from "../../components/customer/CustomerFooter";
import addressService from "../../services/addressService";
import {
  formatPhoneDisplay,
  normalizeWhitespace,
  validateAddressLine,
  validateHumanName,
  validatePhoneNumber,
  validatePlaceName,
  validatePostalCode,
} from "../../utils/validation";

const initialFormData = {
  full_name: "",
  phone_number: "",
  address_line_1: "",
  address_line_2: "",
  landmark: "",
  city: "",
  state: "",
  postal_code: "",
  country: "India",
  address_type: "home",
  is_default: false,
};

function AddressBookPage() {
  const [addresses, setAddresses] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [pageError, setPageError] = useState("");
  const [formError, setFormError] = useState("");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState(null);
  const [formData, setFormData] = useState(initialFormData);

  const loadAddresses = useCallback(async () => {
    try {
      setIsLoading(true);
      setPageError("");

      const data = await addressService.getAddresses();
      setAddresses(Array.isArray(data) ? data : []);
    } catch (error) {
      setPageError(
        error.response?.data?.detail ||
          "Unable to load your saved addresses. Please try again.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAddresses();
  }, [loadAddresses]);

  const openAddForm = () => {
    setEditingAddress(null);
    setFormData({ ...initialFormData });
    setFormError("");
    setIsFormOpen(true);
  };

  const openEditForm = (address) => {
    setEditingAddress(address);
    setFormData({
      full_name: address.full_name || "",
      phone_number: address.phone_number || "",
      address_line_1: address.address_line_1 || "",
      address_line_2: address.address_line_2 || "",
      landmark: address.landmark || "",
      city: address.city || "",
      state: address.state || "",
      postal_code: address.postal_code || "",
      country: address.country || "India",
      address_type: address.address_type || "home",
      is_default: address.is_default || false,
    });
    setFormError("");
    setIsFormOpen(true);
  };

  const closeForm = () => {
    if (isSaving) return;

    setIsFormOpen(false);
    setEditingAddress(null);
    setFormData({ ...initialFormData });
    setFormError("");
  };

  const handleInputChange = (event) => {
    const { name, value, type, checked } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: type === "checkbox" ? checked : value,
    }));

    setFormError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError("");

    const errorMessage =
      validateHumanName(formData.full_name, { label: "Full name", minLength: 2, maxLength: 150 }) ||
      validatePhoneNumber(formData.phone_number, { required: true }) ||
      validateAddressLine(formData.address_line_1, { label: "Address line 1", minLength: 3, maxLength: 255 }) ||
      validateAddressLine(formData.address_line_2, { label: "Address line 2", minLength: 1, maxLength: 255, required: false }) ||
      validateAddressLine(formData.landmark, { label: "Landmark", minLength: 2, maxLength: 150, required: false }) ||
      validatePlaceName(formData.city, { label: "City", minLength: 2, maxLength: 100 }) ||
      validatePlaceName(formData.state, { label: "State", minLength: 2, maxLength: 100 }) ||
      validatePlaceName(formData.country, { label: "Country", minLength: 2, maxLength: 100 }) ||
      validatePostalCode(formData.postal_code, formData.country);

    if (errorMessage) {
      setFormError(errorMessage);
      return;
    }

    const payload = {
      ...formData,
      full_name: normalizeWhitespace(formData.full_name),
      phone_number: formData.phone_number.trim(),
      address_line_1: normalizeWhitespace(formData.address_line_1),
      address_line_2: normalizeWhitespace(formData.address_line_2),
      landmark: normalizeWhitespace(formData.landmark),
      city: normalizeWhitespace(formData.city),
      state: normalizeWhitespace(formData.state),
      country: normalizeWhitespace(formData.country),
      postal_code: normalizeWhitespace(formData.postal_code),
    };

    try {
      setIsSaving(true);

      if (editingAddress) {
        await addressService.updateAddress(editingAddress.id, payload);
      } else {
        await addressService.createAddress(payload);
      }

      setIsFormOpen(false);
      setEditingAddress(null);
      setFormData({ ...initialFormData });

      await loadAddresses();
    } catch (error) {
      const responseData = error.response?.data;

      const message =
        responseData?.detail ||
        responseData?.non_field_errors?.[0] ||
        Object.values(responseData || {})
          .flat()
          .find((value) => typeof value === "string") ||
        "Unable to save this address. Please try again.";

      setFormError(message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (address) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete the address for ${address.full_name}?`,
    );

    if (!confirmed) return;

    try {
      setPageError("");

      await addressService.deleteAddress(address.id);
      await loadAddresses();
    } catch (error) {
      setPageError(
        error.response?.data?.detail ||
          "Unable to delete this address. Please try again.",
      );
    }
  };

  const handleSetDefault = async (address) => {
    try {
      setPageError("");

      await addressService.updateAddress(address.id, {
        is_default: true,
      });

      await loadAddresses();
    } catch (error) {
      setPageError(
        error.response?.data?.detail ||
          "Unable to update the default address. Please try again.",
      );
    }
  };

  return (
    <div className="min-h-screen bg-white">
      <CustomerNavbar />

      <main className="mx-auto max-w-[1280px] px-5 pb-20 pt-12 sm:px-8">
        {/* Page Heading */}
        <section className="mb-10">
          <Link
            to="/profile"
            className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-[#686868] transition hover:text-[#F62440]"
          >
            <ArrowLeft size={17} />
            Back to My Profile
          </Link>
          
          <h1 className="text-3xl font-bold tracking-tight text-[#171717] sm:text-[32px]">
            Address Book
          </h1>

          <p className="mt-2 text-[15px] tracking-wide text-[#686868]">
            Manage your saved delivery addresses.
          </p>
        </section>

        {/* Add Address Button */}
        <div className="mb-7 flex justify-end">
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#F62440] px-7 py-3 text-sm font-semibold tracking-wide text-white transition hover:bg-[#D91D36] sm:w-[298px]"
          >
            <Plus size={18} />
            Add New Address
          </button>
        </div>

        {/* Page Error */}
        {pageError && (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600"
          >
            <span>{pageError}</span>

            <button
              type="button"
              onClick={loadAddresses}
              className="font-semibold underline"
            >
              Try again
            </button>
          </div>
        )}

        {/* Loading */}
        {isLoading ? (
          <div className="flex min-h-[250px] items-center justify-center">
            <LoaderCircle className="animate-spin text-[#F62440]" size={30} />
          </div>
        ) : addresses.length === 0 ? (
          /* Empty State */
          <div className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#EAE4DC] px-6 text-center">
            <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-[#F8F3ED] text-[#686868]">
              <MapPinned size={30} strokeWidth={1.5} />
            </div>

            <h2 className="text-xl font-bold text-[#171717]">
              No saved addresses yet
            </h2>

            <p className="mt-2 max-w-sm text-sm text-[#686868]">
              Add your delivery address to make your future purchases easier.
            </p>

            <button
              type="button"
              onClick={openAddForm}
              className="mt-6 rounded-lg bg-[#F62440] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#D91D36]"
            >
              Add Your First Address
            </button>
          </div>
        ) : (
          /* Address List */
          <div className="space-y-7">
            {addresses.map((address) => {
              const AddressIcon =
                address.address_type === "work"
                  ? BriefcaseBusiness
                  : address.address_type === "home"
                    ? Home
                    : MapPin;

              return (
                <article
                  key={address.id}
                  className="relative min-h-[224px] rounded-2xl border border-[#EAE4DC] bg-white px-6 py-7 sm:px-8 sm:py-8"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-2 pl-1 sm:pl-[68px]">
                      <AddressIcon size={17} className="text-[#686868]" />

                      <span className="text-sm font-semibold uppercase tracking-wide text-[#171717]">
                        {address.address_type}
                      </span>
                    </div>

                    {address.is_default && (
                      <span className="rounded-full bg-[#F3EEE7] px-7 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#686868]">
                        Default
                      </span>
                    )}
                  </div>

                  <div className="mt-5">
                    <h2 className="text-base font-semibold tracking-wide text-[#171717]">
                      {address.full_name}
                    </h2>

                    <div className="mt-2 space-y-1.5 text-sm leading-relaxed tracking-wide text-[#777777]">
                      <p>
                        {address.address_line_1}
                        {address.address_line_2
                          ? `, ${address.address_line_2}`
                          : ""}
                      </p>

                      {address.landmark && <p>{address.landmark}</p>}

                      <p>
                        {address.city}, {address.state} - {address.postal_code}
                      </p>

                      <p>{address.country}</p>

                      <p>{formatPhoneDisplay(address.phone_number)}</p>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
                    {!address.is_default && (
                      <button
                        type="button"
                        onClick={() => handleSetDefault(address)}
                        className="mr-auto text-xs font-semibold text-[#686868] underline underline-offset-4 transition hover:text-[#F62440]"
                      >
                        Set as Default
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openEditForm(address)}
                      className="inline-flex min-w-[94px] items-center justify-center gap-2 rounded-lg border border-[#EAE4DC] px-5 py-2.5 text-sm font-semibold text-[#171717] transition hover:bg-[#F8F3ED]"
                    >
                      <Pencil size={14} />
                      Edit
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(address)}
                      className="inline-flex min-w-[94px] items-center justify-center gap-2 rounded-lg border border-[#F62440] px-5 py-2.5 text-sm font-medium text-[#F62440] transition hover:bg-red-50"
                    >
                      <Trash2 size={14} />
                      Delete
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Add / Edit Address Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 px-4 py-6">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="address-form-title"
            className="my-auto max-h-[92vh] w-full max-w-[650px] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl sm:p-8"
          >
            <div className="mb-7 flex items-center justify-between gap-4">
              <div>
                <h2
                  id="address-form-title"
                  className="text-xl font-bold text-[#171717]"
                >
                  {editingAddress ? "Edit Address" : "Add New Address"}
                </h2>

                <p className="mt-1 text-sm text-[#686868]">
                  Enter your delivery address details.
                </p>
              </div>

              <button
                type="button"
                onClick={closeForm}
                disabled={isSaving}
                aria-label="Close form"
                className="rounded-full p-2 text-[#686868] transition hover:bg-[#F8F3ED]"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <FormField
                  label="Full Name"
                  name="full_name"
                  value={formData.full_name}
                  onChange={handleInputChange}
                  required
                  placeholder="Enter recipient name"
                />

                <FormField
                  label="Phone Number"
                  name="phone_number"
                  value={formData.phone_number}
                  onChange={handleInputChange}
                  required
                  type="tel"
                  placeholder="Enter phone number"
                />

                <div className="sm:col-span-2">
                  <FormField
                    label="Address Line 1"
                    name="address_line_1"
                    value={formData.address_line_1}
                    onChange={handleInputChange}
                    required
                    placeholder="House / Flat / Building"
                  />
                </div>

                <div className="sm:col-span-2">
                  <FormField
                    label="Address Line 2"
                    name="address_line_2"
                    value={formData.address_line_2}
                    onChange={handleInputChange}
                    placeholder="Street / Area (optional)"
                  />
                </div>

                <FormField
                  label="Landmark"
                  name="landmark"
                  value={formData.landmark}
                  onChange={handleInputChange}
                  placeholder="Nearby landmark (optional)"
                />

                <FormField
                  label="City"
                  name="city"
                  value={formData.city}
                  onChange={handleInputChange}
                  required
                  placeholder="Enter city"
                />

                <FormField
                  label="State"
                  name="state"
                  value={formData.state}
                  onChange={handleInputChange}
                  required
                  placeholder="Enter state"
                />

                <FormField
                  label="Postal Code"
                  name="postal_code"
                  value={formData.postal_code}
                  onChange={handleInputChange}
                  required
                  placeholder="Enter postal code"
                />

                <FormField
                  label="Country"
                  name="country"
                  value={formData.country}
                  onChange={handleInputChange}
                  required
                  placeholder="Enter country"
                />

                <div>
                  <label
                    htmlFor="address_type"
                    className="mb-2 block text-sm font-medium text-[#686868]"
                  >
                    Address Type
                  </label>

                  <select
                    id="address_type"
                    name="address_type"
                    value={formData.address_type}
                    onChange={handleInputChange}
                    className="h-[46px] w-full rounded-lg border border-[#EAE4DC] bg-white px-4 text-sm text-[#171717] outline-none focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10"
                  >
                    <option value="home">Home</option>
                    <option value="work">Work</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>

              <label className="mt-6 flex cursor-pointer items-center gap-3 text-sm text-[#171717]">
                <input
                  type="checkbox"
                  name="is_default"
                  checked={formData.is_default}
                  onChange={handleInputChange}
                  className="h-4 w-4 accent-[#F62440]"
                />
                Set as my default address
              </label>

              {formError && (
                <p
                  role="alert"
                  className="mt-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600"
                >
                  {formError}
                </p>
              )}

              <div className="mt-8 flex flex-wrap justify-end gap-3">
                <button
                  type="button"
                  onClick={closeForm}
                  disabled={isSaving}
                  className="min-w-[105px] rounded-lg border border-[#EAE4DC] px-5 py-3 text-sm font-semibold text-[#171717] transition hover:bg-[#F8F3ED] disabled:opacity-60"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex min-w-[145px] items-center justify-center gap-2 rounded-lg bg-[#F62440] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#D91D36] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSaving && (
                    <LoaderCircle size={16} className="animate-spin" />
                  )}

                  {isSaving
                    ? "Saving..."
                    : editingAddress
                      ? "Save Changes"
                      : "Add Address"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      <CustomerFooter />
    </div>
  );
}

function FormField({
  label,
  name,
  value,
  onChange,
  required = false,
  type = "text",
  placeholder = "",
}) {
  return (
    <div>
      <label
        htmlFor={name}
        className="mb-2 block text-sm font-medium text-[#686868]"
      >
        {label}
        {required && <span className="ml-1 text-[#F62440]">*</span>}
      </label>

      <input
        id={name}
        name={name}
        type={type}
        value={value}
        onChange={onChange}
        required={required}
        placeholder={placeholder}
        className="h-[46px] w-full rounded-lg border border-[#EAE4DC] bg-white px-4 text-sm text-[#171717] outline-none transition placeholder:text-[#99918A] focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10"
      />
    </div>
  );
}

export default AddressBookPage;
