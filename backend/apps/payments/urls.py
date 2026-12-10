from django.urls import path

from .views import (
    CreateRazorpayPaymentView,
    VerifyRazorpayPaymentView, 
    RazorpayPaymentFailureView 
)

urlpatterns = [
    path("create/",CreateRazorpayPaymentView.as_view(),name="create-razorpay-payment",),
    path("verify/",VerifyRazorpayPaymentView.as_view(),name="verify-razorpay-payment",),
    path("failure/",RazorpayPaymentFailureView.as_view(),name="razorpay-payment-failure",),
]