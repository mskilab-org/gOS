import React, { Component } from "react";
import PropTypes from "prop-types";
import { Alert, Button, Input, Space, Typography, Upload } from "antd";
import { withTranslation } from "react-i18next";
import { isPlausibleGdcToken } from "../../services/alignmentSources/GdcSliceAlignmentSource";

const GDC_PORTAL_URL = "https://portal.gdc.cancer.gov/";

// Asks the visitor for their own GDC token before controlled-access reads are requested.
export class GdcTokenPrompt extends Component {
  state = {
    value: "",
    invalid: false,
    checking: false,
    failure: null,
  };

  mounted = false;

  componentDidMount() {
    this.mounted = true;
  }

  componentWillUnmount() {
    this.mounted = false;
  }

  handleChange = (event) => {
    this.setState({ value: event.target.value, invalid: false, failure: null });
  };

  // Reads the token file downloaded from the GDC portal; nothing is uploaded.
  handleFile = (file) => {
    const reader = new FileReader();
    reader.onload = () => this.submit(String(reader.result || ""));
    reader.readAsText(file);
    return false;
  };

  // onSubmit may take several seconds (the token is checked against GDC), so
  // the controls stay disabled with a spinner until it settles.
  submit = async (raw) => {
    if (this.state.checking) return;
    const token = String(raw || "").trim();
    if (!isPlausibleGdcToken(token)) {
      this.setState({ invalid: true, failure: null });
      return;
    }
    this.setState({ invalid: false, failure: null, checking: true });
    try {
      await this.props.onSubmit(token);
      if (this.mounted) this.setState({ value: "", checking: false });
    } catch (err) {
      if (this.mounted) {
        this.setState({
          checking: false,
          failure: err?.refused ? "refused" : "unreachable",
        });
      }
    }
  };

  render() {
    const { t } = this.props;
    const { value, invalid, checking, failure } = this.state;
    return (
      <Space
        direction="vertical"
        size="middle"
        style={{ padding: 16, maxWidth: 640 }}
      >
        <Typography.Text strong>
          {t("components.gdc-token-prompt.title")}
        </Typography.Text>
        <Typography.Text type="secondary">
          {t("components.gdc-token-prompt.description")}{" "}
          <a href={GDC_PORTAL_URL} target="_blank" rel="noopener noreferrer">
            {t("components.gdc-token-prompt.portal-link")}
          </a>
        </Typography.Text>
        <Space>
          {/* Not a password field: browsers would fill in a saved login. */}
          <Input
            aria-label={t("components.gdc-token-prompt.placeholder")}
            placeholder={t("components.gdc-token-prompt.placeholder")}
            value={value}
            onChange={this.handleChange}
            onPressEnter={() => this.submit(value)}
            autoComplete="off"
            disabled={checking}
            spellCheck={false}
            style={{ width: 320, WebkitTextSecurity: value ? "disc" : "none" }}
          />
          <Button
            type="primary"
            loading={checking}
            onClick={() => this.submit(value)}
          >
            {checking
              ? t("components.gdc-token-prompt.checking")
              : t("components.gdc-token-prompt.submit")}
          </Button>
          <Upload
            accept=".txt,text/plain"
            disabled={checking}
            showUploadList={false}
            beforeUpload={this.handleFile}
          >
            <Button disabled={checking}>
              {t("components.gdc-token-prompt.load-file")}
            </Button>
          </Upload>
        </Space>
        {invalid && (
          <Alert
            type="error"
            showIcon
            message={t("components.gdc-token-prompt.invalid")}
          />
        )}
        {checking && (
          <Typography.Text type="secondary" role="status">
            {t("components.gdc-token-prompt.checking-detail")}
          </Typography.Text>
        )}
        {failure && (
          <Alert
            type="error"
            showIcon
            message={t(`components.gdc-token-prompt.${failure}`)}
          />
        )}
        <Typography.Text type="secondary">
          {t("components.gdc-token-prompt.privacy")}
        </Typography.Text>
      </Space>
    );
  }
}
GdcTokenPrompt.propTypes = {
  onSubmit: PropTypes.func.isRequired,
};

export default withTranslation("common")(GdcTokenPrompt);
